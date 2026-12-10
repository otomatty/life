import { COSTS } from "../costs";
import { prepay } from "../loan";
import type { MarketYear } from "../market";
import { clamp, man, yen } from "../money";
import type { PlayerState } from "../player";
import { addFlag } from "../player";
import { ACCOUNTS, sell } from "../portfolio";
import type { Rng } from "../rng";
import type { Rules } from "../rules";
import { addLoan, coverShortfall, investAmount } from "../year";
import type { Effect } from "./types";

export interface EffectContext {
  market: MarketYear;
  rules: Rules;
  rng: Rng;
}

export interface EffectResult {
  notes: string[];
  /** chance の結果（演出用） */
  outcomes: boolean[];
}

/** 選択肢の効果を順に適用する。プレイヤーの状態を直接書き換える。 */
export function applyEffects(
  p: PlayerState,
  effects: readonly Effect[],
  ctx: EffectContext,
): EffectResult {
  const result: EffectResult = { notes: [], outcomes: [] };
  for (const effect of effects) applyEffect(p, effect, ctx, result);
  coverShortfall(p, ctx.rules, result.notes);
  return result;
}

function applyEffect(p: PlayerState, e: Effect, ctx: EffectContext, out: EffectResult): void {
  const scale = ctx.market.priceIndex;
  switch (e.type) {
    case "cash":
      p.cash += yen(e.amount * scale);
      return;
    case "cashRatioOfGross":
      p.cash += yen(p.career.gross * e.ratio);
      return;
    case "happiness":
      p.happiness = clamp(p.happiness + e.amount, 0, 100);
      return;
    case "loan":
      addLoan(p, { ...e.loan, balance: yen(e.loan.balance * scale) });
      p.cash += yen(e.loan.balance * scale);
      return;
    case "insurance":
      p.insurance[e.key] = e.value;
      return;
    case "insuredLoss": {
      const cost = yen(e.cost * scale);
      const covered = p.insurance[e.insurance] ? yen(cost * e.coverage) : 0;
      p.cash -= cost - covered;
      if (covered > 0) out.notes.push("保険でかなりの部分がまかなえた");
      return;
    }
    case "marry":
      p.family.married = true;
      p.family.spouseGross = e.spouseGross;
      return;
    case "child":
      p.family.childAges.push(0);
      return;
    case "buyHome": {
      const price = yen(e.price * scale);
      const down = Math.min(yen(e.downPayment * scale), Math.max(0, p.cash));
      p.cash -= down;
      addLoan(p, {
        kind: "mortgage",
        balance: price - down,
        rateType: e.rateType,
        rate: e.rate,
        yearsLeft: e.years,
      });
      p.housing = { kind: "own", rent: 0, homeValue: price };
      p.insurance.fire = true;
      return;
    }
    case "salary":
      p.career.gross = yen(p.career.gross * e.ratio);
      return;
    case "retire":
      if (p.career.status === "employed") {
        const years = p.career.employeeMonths / 12;
        p.cash += yen(years * p.career.gross * COSTS.severanceRate);
        p.career.status = "retired";
      }
      return;
    case "flag":
      addFlag(p, e.flag);
      return;
    case "plan":
      p.plan = { ...p.plan, ...e.plan };
      return;
    case "allocation":
      p.plan.allocation = { ...e.allocation };
      return;
    case "monthlyInvestAtLeast":
      p.plan.monthlyInvest = Math.max(p.plan.monthlyInvest, e.amount);
      return;
    case "invest": {
      const amount = yen(Math.max(0, p.cash) * e.ratioOfCash);
      investAmount(p, e.asset, amount, ctx.rules);
      return;
    }
    case "investAmount":
      investAmount(p, e.asset, yen(e.amount * scale), ctx.rules);
      return;
    case "toDeposit": {
      const amount = yen(Math.max(0, p.cash) * e.ratioOfCash);
      p.cash -= amount;
      p.portfolio.deposit += amount;
      return;
    }
    case "sellRatio": {
      const accounts = e.accounts ?? ACCOUNTS;
      for (const account of accounts) {
        for (const asset of e.assets) {
          const position = p.portfolio.positions[account][asset];
          const r = sell(p.portfolio, account, asset, yen(position.value * e.ratio), ctx.rules);
          p.cash += r.net;
          p.stats.taxPaid += r.tax;
        }
      }
      return;
    }
    case "lose": {
      const amount = yen(e.amount * scale);
      const available = Math.max(0, p.cash) + p.portfolio.deposit;
      const lost = Math.min(amount, Math.max(available, man(5)));
      p.cash -= lost;
      if (e.scam) p.stats.scamLoss += lost;
      return;
    }
    case "refinanceToFixed": {
      const mortgage = p.loans.find((l) => l.kind === "mortgage" && l.rateType === "variable");
      if (!mortgage) return;
      mortgage.rateType = "fixed";
      mortgage.rate = e.rate;
      p.cash -= yen(e.fee * scale);
      return;
    }
    case "prepayMortgage": {
      const mortgage = p.loans.find((l) => l.kind === "mortgage");
      if (!mortgage) return;
      const paid = prepay(mortgage, yen(Math.max(0, p.cash) * e.ratioOfCash));
      p.cash -= paid;
      return;
    }
    case "stream": {
      p.streams = p.streams.filter((s) => s.id !== e.id);
      p.streams.push({ id: e.id, label: e.label, amount: e.amount, yearsLeft: e.years });
      return;
    }
    case "endStream":
      p.streams = p.streams.filter((s) => s.id !== e.id);
      return;
    case "moveOut":
      if (p.housing.kind === "parents") {
        p.housing = { kind: "rent", rent: COSTS.rentSingle, homeValue: 0 };
      }
      return;
    case "speculate": {
      const stake = yen(Math.max(0, p.cash) * e.ratioOfCash);
      if (stake <= 0) return;
      const win = ctx.rng.chance(e.winProbability);
      out.outcomes.push(win);
      const change = yen(stake * ((win ? e.winMultiple : e.loseMultiple) - 1));
      p.cash += change;
      p.stats.speculationGain += change;
      return;
    }
    case "positionMultiplier": {
      for (const account of ACCOUNTS) {
        const position = p.portfolio.positions[account][e.asset];
        position.value = yen(position.value * e.multiplier);
      }
      return;
    }
    case "chance": {
      const ok = ctx.rng.chance(e.probability);
      out.outcomes.push(ok);
      for (const inner of ok ? e.success : e.failure) applyEffect(p, inner, ctx, out);
      return;
    }
  }
}
