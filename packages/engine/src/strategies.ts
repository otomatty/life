import { findEvent } from "./events/catalog";
import { hasEmergencyFund } from "./events/effects";
import { estimateEffects } from "./events/evaluate";
import { type ChoiceTag, type EventChoice, SQUARE_KINDS, type SquareKind } from "./events/types";
import {
  applyAction,
  availableChoices,
  createGame,
  currentMarket,
  type GameState,
  lastYearNews,
  type Trade,
} from "./game";
import { DEFAULT_JOB_ID, type Education } from "./jobs";
import { MAN, yen } from "./money";
import type { PlayerState, YearPlan } from "./player";
import { ACCOUNTS, INVEST_ASSET_IDS, investedValue } from "./portfolio";
import { deriveSeed, Rng } from "./rng";
import { annualExpenses } from "./year";

/**
 * 自動でプレイする方針。CPU対戦相手と、バランス検証（どの生き方が有利になりすぎていないか）に使う。
 */
export interface Strategy {
  id: string;
  label: string;
  /** 好む選択肢の性格（前から順に探す） */
  preference: readonly ChoiceTag[];
  /** 投資につながる選択肢を避ける */
  avoidInvesting?: boolean;
  /** 説明（画面用） */
  description: string;
  /** 選択肢を自分で見積もって選ぶ（指定がなければ preference の順に選ぶ） */
  choose?(
    p: PlayerState,
    game: GameState,
    choices: readonly EventChoice[],
  ): EventChoice | undefined;
  /** 毎年の計画。物価だけを渡し、これからの値動きは見せない */
  plan(p: PlayerState, priceIndex: number): Partial<YearPlan>;
  /** 年末の売買 */
  trades?(p: PlayerState, game: GameState): Trade[];
}

const monthlyShare = (p: PlayerState, ratio: number): number =>
  p.career.status === "employed" ? yen((p.career.gross * ratio) / 12) : 0;

/** 収入でまかなえる生活水準を選ぶ（収入が少ないうちは節約する） */
function livingFor(p: PlayerState, priceIndex: number): "frugal" | "standard" {
  if (p.career.status !== "employed") return "standard";
  const standard = annualExpenses({ ...p, plan: { ...p.plan, living: "standard" } }, priceIndex);
  const income = (p.career.gross + p.family.spouseGross * p.career.wageIndex) * 0.78;
  return income >= standard * 1.08 ? "standard" : "frugal";
}

function sellAllEquities(p: PlayerState): Trade[] {
  const trades: Trade[] = [];
  for (const account of ACCOUNTS) {
    for (const asset of INVEST_ASSET_IDS) {
      if (asset === "bond") continue;
      const value = p.portfolio.positions[account][asset].value;
      if (value > 0) trades.push({ side: "sell", account, asset, amount: value });
    }
  }
  return trades;
}

export const STRATEGIES: Record<string, Strategy> = {
  steady: {
    id: "steady",
    label: "コツコツ積立",
    description: "生活防衛資金を作り、全世界株式に毎月積み立てる。勝負はしない。",
    preference: ["prudent", "neutral"],
    plan: (p, priceIndex) => ({
      living: livingFor(p, priceIndex),
      monthlyInvest: monthlyShare(p, hasEmergencyFund(p, priceIndex) ? 0.12 : 0.08),
      monthlyDeposit: hasEmergencyFund(p, priceIndex) ? 0 : monthlyShare(p, 0.04),
      allocation: { bond: 0, worldIndex: 1, domesticIndex: 0, growthStock: 0 },
    }),
  },
  cashOnly: {
    id: "cashOnly",
    label: "預金ひとすじ",
    description: "投資はせず、定期預金だけで貯める。",
    preference: ["prudent", "neutral"],
    avoidInvesting: true,
    plan: (p, priceIndex) => ({
      living: livingFor(p, priceIndex),
      monthlyInvest: 0,
      monthlyDeposit: monthlyShare(p, 0.12),
    }),
  },
  panic: {
    id: "panic",
    label: "下がると売る",
    description: "積み立てるが、景気が悪くなると怖くなって売り、良くなると買い直す。",
    preference: ["panic", "prudent", "neutral"],
    plan: (p, priceIndex) =>
      p.flags.includes("panic-out")
        ? { living: livingFor(p, priceIndex), monthlyInvest: 0 }
        : {
            living: livingFor(p, priceIndex),
            monthlyInvest: monthlyShare(p, 0.12),
            allocation: { bond: 0, worldIndex: 1, domesticIndex: 0, growthStock: 0 },
          },
    trades: (p, game) => {
      const regime = lastYearNews(game)?.regime;
      if (regime === "crisis" || regime === "recession") {
        if (!p.flags.includes("panic-out")) p.flags.push("panic-out");
        return sellAllEquities(p);
      }
      if (regime === "boom" && p.flags.includes("panic-out")) {
        p.flags.splice(p.flags.indexOf("panic-out"), 1);
        return [
          { side: "buy", account: "growth", asset: "worldIndex", amount: yen(p.cash * 0.6) },
          { side: "buy", account: "taxable", asset: "worldIndex", amount: yen(p.cash * 0.6) },
        ];
      }
      return [];
    },
  },
  highRisk: {
    id: "highRisk",
    label: "ハイリスク・ハイリターン",
    description:
      "成長株に集中し、勝負の選択肢は状況を見ずにすべて選ぶ。当たれば大きいが、外れることも多い。",
    preference: ["risky", "prudent", "neutral"],
    plan: (p, priceIndex) => ({
      living: livingFor(p, priceIndex),
      monthlyInvest: monthlyShare(p, 0.12),
      allocation: { bond: 0, worldIndex: 0, domesticIndex: 0, growthStock: 1 },
    }),
  },
  skilled: {
    id: "skilled",
    label: "攻めと守りの両立",
    description:
      "守り（生活防衛資金・NISA・分散・学び）を固めたうえで、成功の見込みが高いときだけ、失っても困らない額で勝負する。",
    preference: ["prudent", "neutral", "risky"],
    plan: (p, priceIndex) => {
      const safe = hasEmergencyFund(p, priceIndex);
      const working = p.career.status === "employed";
      return {
        // 若いうちは暮らしを大きくせず、早く投資に回す（時間を味方にする）
        living: p.age < 30 ? "frugal" : livingFor(p, priceIndex),
        // 若いうちほど学びの効果が長く続く
        study: !working || p.career.level >= 6 ? "none" : p.age < 45 ? "serious" : "light",
        useNisa: p.age >= 18 && working ? true : p.plan.useNisa,
        monthlyInvest: monthlyShare(p, safe ? 0.18 : 0.06),
        monthlyDeposit: safe ? 0 : monthlyShare(p, 0.08),
        // 中心は分散、一部だけ成長株。年齢とともに値動きの小さい資産を増やす
        allocation:
          p.age < 50
            ? { bond: 0, worldIndex: 0.8, domesticIndex: 0, growthStock: 0.2 }
            : p.age < 60
              ? { bond: 0.2, worldIndex: 0.7, domesticIndex: 0, growthStock: 0.1 }
              : { bond: 0.4, worldIndex: 0.6, domesticIndex: 0, growthStock: 0 },
      };
    },
    choose: (p, game, choices) => {
      const ctx = {
        market: currentMarket(game),
        news: lastYearNews(game),
        happinessValue: 8 * MAN,
      };
      const liquid = Math.max(0, p.cash) + p.portfolio.deposit;
      // 最悪の場合でも、すぐ使えるお金の3割（か年収の1割）までしか失わない勝負だけを選ぶ
      const limit = Math.max(liquid * 0.3, p.career.gross * 0.1);
      const order = ["prudent", "neutral", "risky"] as const;
      const rank = (c: EventChoice): number => {
        const i = order.findIndex((t) => c.tags.includes(t));
        return i < 0 ? order.length : i;
      };
      let best: { choice: EventChoice; value: number } | undefined;
      for (const choice of choices) {
        if (choice.tags.includes("scam") || choice.tags.includes("panic")) continue;
        const estimate = estimateEffects(p, choice.effects, ctx);
        if (-estimate.worst > limit && choice.tags.includes("risky")) continue;
        const better =
          !best ||
          estimate.expected > best.value + MAN ||
          (Math.abs(estimate.expected - best.value) <= MAN && rank(choice) < rank(best.choice));
        if (better) best = { choice, value: estimate.expected };
      }
      return best?.choice;
    },
    trades: (p, game) => {
      const trades: Trade[] = [];
      // 1社の株が増えすぎたら、一部を売って分散に戻す（リバランス）
      const invested = investedValue(p.portfolio);
      let growth = 0;
      for (const account of ACCOUNTS) growth += p.portfolio.positions[account].growthStock.value;
      const target = p.age < 50 ? 0.2 : p.age < 60 ? 0.1 : 0;
      let freed = 0;
      if (invested > 0 && growth / invested > target + 0.1) {
        const excessRatio = (growth - invested * target) / growth;
        for (const account of ACCOUNTS) {
          const value = p.portfolio.positions[account].growthStock.value;
          if (value > 0) {
            const amount = yen(value * excessRatio);
            trades.push({ side: "sell", account, asset: "growthStock", amount });
            freed += amount;
          }
        }
      }
      // 生活費1年分を超えるお金は寝かせず、分散した投資に回す
      const reserve = annualExpenses(p, currentMarket(game).priceIndex);
      const surplus = Math.max(0, p.cash - reserve) + freed * 0.8;
      if (surplus > 10 * MAN && p.age < 65) {
        const asset = p.age < 60 ? "worldIndex" : "bond";
        for (const account of ["tsumitate", "growth", "taxable"] as const) {
          trades.push({ side: "buy", account, asset, amount: yen(surplus) });
        }
      }
      return trades;
    },
  },
};

const INVESTING_EFFECTS = new Set(["invest", "monthlyInvestAtLeast", "buyHome"]);

export function pickChoice(
  strategy: Strategy,
  choices: readonly EventChoice[],
  p?: PlayerState,
  game?: GameState,
): EventChoice | undefined {
  if (strategy.choose && p && game) {
    const chosen = strategy.choose(p, game, choices);
    if (chosen) return chosen;
  }
  const usable = strategy.avoidInvesting
    ? choices.filter((c) => !c.effects.some((e) => INVESTING_EFFECTS.has(e.type)))
    : choices;
  const pool = usable.length > 0 ? usable : choices;
  for (const tag of strategy.preference) {
    const found = pool.find((c) => c.tags.includes(tag));
    if (found) return found;
  }
  return pool[0];
}

const SQUARE_WEIGHT: Record<SquareKind, number> = {
  bonus: 0.15,
  expense: 0.15,
  life: 0.2,
  career: 0.12,
  market: 0.15,
  risk: 0.12,
  trap: 0.11,
};

export interface AutoPlayer {
  id: string;
  strategy: string;
  education?: Education;
  jobId?: string;
}

/** 方針どおりに最後まで自動でプレイする。 */
export function playGame(seed: number, players: readonly AutoPlayer[], endAge = 70): GameState {
  let game = createGame(
    { seed, endAge },
    players.map((a) => ({
      id: a.id,
      name: STRATEGIES[a.strategy]?.label ?? a.id,
      jobId: a.jobId ?? DEFAULT_JOB_ID,
      // 職業を指定しない比較では、大学卒の会社員にそろえる
      ...(a.education
        ? { education: a.education }
        : a.jobId
          ? {}
          : { education: "university" as const }),
    })),
  );
  const board = new Rng(deriveSeed(seed, "board"));
  while (!game.finished) {
    for (const auto of players) {
      const strategy = STRATEGIES[auto.strategy];
      if (!strategy) throw new Error(`方針がありません: ${auto.strategy}`);
      const player = game.players.find((p) => p.id === auto.id);
      if (!player) continue;
      game = applyAction(game, {
        type: "setPlan",
        playerId: auto.id,
        plan: strategy.plan(player, currentMarket(game).priceIndex),
      });
      const square = board.weighted(SQUARE_KINDS, (k) => SQUARE_WEIGHT[k]) ?? "life";
      game = applyAction(game, { type: "land", playerId: auto.id, square });
      if (game.pending[auto.id]) {
        const pending = game.pending[auto.id];
        const event = pending ? findEvent(pending.eventId) : undefined;
        const current = game.players.find((p) => p.id === auto.id);
        const choice = event
          ? pickChoice(strategy, availableChoices(game, auto.id), current, game)
          : undefined;
        if (choice)
          game = applyAction(game, { type: "choose", playerId: auto.id, choiceId: choice.id });
      }
      if (strategy.trades) {
        const draft = structuredClone(game);
        const draftPlayer = draft.players.find((p) => p.id === auto.id);
        if (draftPlayer) {
          const trades = strategy.trades(draftPlayer, draft);
          // 方針が書き換えたフラグを反映してから売買する
          game = {
            ...game,
            players: game.players.map((p) =>
              p.id === auto.id ? { ...p, flags: draftPlayer.flags } : p,
            ),
          };
          if (trades.length > 0)
            game = applyAction(game, { type: "trade", playerId: auto.id, trades });
        }
      }
    }
    game = applyAction(game, { type: "endYear" });
  }
  return game;
}
