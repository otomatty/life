import { gainExp, scaleSalary, setJob, severancePay, shiftLevel } from "../career";
import { COSTS } from "../costs";
import { prepay } from "../loan";
import type { MarketYear } from "../market";
import { clamp, MAN, man, yen } from "../money";
import {
  catchUpPensionMonths,
  deferredPensionCost,
  deferredPensionIncrease,
  estimatePension,
  payDeferredPension,
  qualifiesForDisabilityPension,
} from "../pension";
import type { PlayerState } from "../player";
import { addFlag } from "../player";
import { ACCOUNTS, sell } from "../portfolio";
import { Rng } from "../rng";
import type { Rules } from "../rules";
import { addLoan, annualExpenses, coverShortfall, investAmount } from "../year";
import type { Effect, Odds } from "./types";

export interface EffectContext {
  market: MarketYear;
  /** 去年の市場（ニュース）。確率の上乗せに使う。 */
  news?: MarketYear | null;
  rules: Rules;
  rng: Rng;
}

export interface EffectResult {
  notes: string[];
  /** chance の結果（演出用） */
  outcomes: boolean[];
}

/** その年の物価での生活費6か月分を、現金と預金で持てているか */
export function hasEmergencyFund(p: PlayerState, priceIndex: number): boolean {
  return p.cash + p.portfolio.deposit >= annualExpenses(p, priceIndex) / 2;
}

/** 成功の見込みを動かす条件の内訳。画面で「なぜこの見込みか」を見せる。 */
export interface OddsFactor {
  kind: "level" | "preparation" | "news" | "buffer";
  /** 高校生が読める説明。フラグの名前は出さない。 */
  label: string;
  /** 今の状況での上乗せ */
  delta: number;
  /**
   * 条件を満たしたときの上乗せ。
   * 去年の景気は、今見えている景気の上乗せと同じ。
   * 職業のレベルは、レベル6のときの上乗せ。
   */
  max: number;
}

/**
 * 成功の見込みへの上乗せを、条件ごとに分ける。
 * 準備のフラグは1つにまとめる（画面にフラグ名を出さないため）。
 */
export function oddsFactors(
  p: PlayerState,
  news: MarketYear | null | undefined,
  priceIndex: number,
  odds?: Odds,
): OddsFactor[] {
  if (!odds) return [];
  const factors: OddsFactor[] = [];
  if (odds.perLevel) {
    factors.push({
      kind: "level",
      label: "職業のレベル",
      delta: (p.career.level - 1) * odds.perLevel,
      max: 5 * odds.perLevel,
    });
  }
  if (odds.flags && Object.keys(odds.flags).length > 0) {
    let delta = 0;
    let max = 0;
    for (const [flag, bonus] of Object.entries(odds.flags)) {
      max += bonus;
      if (p.flags.includes(flag)) delta += bonus;
    }
    factors.push({ kind: "preparation", label: "準備してきたこと", delta, max });
  }
  if (odds.news) {
    const delta = news ? (odds.news[news.regime] ?? 0) : 0;
    factors.push({ kind: "news", label: "去年の景気", delta, max: delta });
  }
  if (odds.buffer) {
    factors.push({
      kind: "buffer",
      label: "生活費6か月分の蓄え",
      delta: hasEmergencyFund(p, priceIndex) ? odds.buffer : 0,
      max: odds.buffer,
    });
  }
  return factors;
}

/** その人の今の状況での成功確率。画面に「成功の見込み」として見せてよい。 */
export function effectiveProbability(
  p: PlayerState,
  news: MarketYear | null | undefined,
  priceIndex: number,
  base: number,
  odds?: Odds,
): number {
  if (!odds) return base;
  let x = base;
  for (const factor of oddsFactors(p, news, priceIndex, odds)) x += factor.delta;
  return clamp(x, 0.02, 0.95);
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

/**
 * effects[index] の抽選をする時点のプレイヤー。画面の「成功の見込み」に使う。
 * 先に書かれた支払いなどを複製に適用するので、元の p は変わらない。
 * 乱数で結果が決まる効果（chance・speculate・exp）は、選ぶ前にはわからないので飛ばす。
 */
export function playerAtOdds(
  p: PlayerState,
  effects: readonly Effect[],
  index: number,
  ctx: Pick<EffectContext, "market" | "rules">,
): PlayerState {
  const copy = structuredClone(p);
  // applyEffect の形に合わせるための乱数。下で飛ばすので使われない。
  const full: EffectContext = { ...ctx, rng: new Rng(0) };
  const unused: EffectResult = { notes: [], outcomes: [] };
  for (const effect of effects.slice(0, index)) {
    if (effect.type === "chance" || effect.type === "speculate" || effect.type === "exp") continue;
    applyEffect(copy, effect, full, unused);
  }
  return copy;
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
    case "happiness": {
      const before = p.happiness;
      p.happiness = clamp(p.happiness + e.amount, 0, 100);
      p.happinessFromEvents += p.happiness - before;
      return;
    }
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
      scaleSalary(p, e.ratio);
      return;
    case "exp": {
      const before = out.notes.length;
      gainExp(p, e.amount, ctx.rng, out.notes);
      if (out.notes.length === before && p.career.status === "employed") {
        out.notes.push(`経験値が${e.amount}たまった`);
      }
      return;
    }
    case "level":
      if (p.career.status === "employed") shiftLevel(p, e.delta);
      return;
    case "job": {
      if (p.career.status !== "employed") return;
      const current = p.career.level;
      const level =
        e.level === "keep"
          ? current
          : e.level === "down"
            ? current - 1
            : e.level === "half"
              ? Math.ceil(current / 2)
              : e.level;
      setJob(p, e.jobId, Math.max(1, level));
      return;
    }
    case "retire":
      if (p.career.status === "employed") {
        p.cash += severancePay(p);
        p.career.status = "retired";
      }
      return;
    case "studentPension":
      p.career.studentPension = e.applied ? "deferred" : "unpaid";
      out.notes.push(
        e.applied
          ? "学生納付特例を申請した。学生の間の保険料は、支払いを先に延ばした期間として記録する"
          : "学生の間の保険料は、納めていない期間（未納）として記録する",
      );
      return;
    case "payDeferredPension": {
      if (catchUpPensionMonths(p, ctx.rules) === 0) return;
      const cost = deferredPensionCost(p, ctx.rules, scale);
      const increase = deferredPensionIncrease(p, ctx.rules, scale);
      p.cash -= cost;
      payDeferredPension(p, ctx.rules);
      out.notes.push(
        `後から納めた保険料は${cost.toLocaleString("ja-JP")}円。65歳からの年金が1年に約${increase.toLocaleString("ja-JP")}円増える（今の物価、税や保険料を引く前）`,
      );
      return;
    }
    case "disabilityPension":
      if (qualifiesForDisabilityPension(p, ctx.rules)) {
        applyEffect(
          p,
          {
            type: "stream",
            id: "disability-pension",
            label: "障害基礎年金",
            amount: ctx.rules.pension.disabilityGrade2,
            years: e.years,
          },
          ctx,
          out,
        );
        out.notes.push(`障害基礎年金を受け取れることになった（このゲームでは${e.years}年間）`);
      } else {
        out.notes.push("保険料の未納があり、障害年金を受け取れなかった");
      }
      return;
    case "pensionEstimate": {
      const startAge = ctx.rules.pension.startAge;
      const annual = estimatePension(p, ctx.rules, startAge, scale);
      out.notes.push(
        `これまでの記録だと、${startAge}歳からの年金は1年に約${Math.round(annual / MAN).toLocaleString("ja-JP")}万円（今の物価）`,
      );
      return;
    }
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
      const win = ctx.rng.chance(
        effectiveProbability(p, ctx.news, ctx.market.priceIndex, e.winProbability, e.odds),
      );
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
      const ok = ctx.rng.chance(
        effectiveProbability(p, ctx.news, ctx.market.priceIndex, e.probability, e.odds),
      );
      out.outcomes.push(ok);
      for (const inner of ok ? e.success : e.failure) applyEffect(p, inner, ctx, out);
      return;
    }
  }
}
