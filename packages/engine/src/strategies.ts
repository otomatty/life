import { findEvent } from "./events/catalog";
import { type ChoiceTag, type EventChoice, SQUARE_KINDS, type SquareKind } from "./events/types";
import {
  applyAction,
  availableChoices,
  createGame,
  type GameState,
  lastYearNews,
  type Trade,
} from "./game";
import { yen } from "./money";
import type { Education, PlayerState, YearPlan } from "./player";
import { ACCOUNTS, INVEST_ASSET_IDS } from "./portfolio";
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
  /** 毎年の計画 */
  plan(p: PlayerState): Partial<YearPlan>;
  /** 年末の売買 */
  trades?(p: PlayerState, game: GameState): Trade[];
}

const monthlyShare = (p: PlayerState, ratio: number): number =>
  p.career.status === "employed" ? yen((p.career.gross * ratio) / 12) : 0;

/** 生活費の6か月分を預金で持てているか */
const hasEmergencyFund = (p: PlayerState): boolean =>
  p.cash + p.portfolio.deposit >= annualExpenses(p, 1) / 2;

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
    preference: ["prudent", "neutral"],
    plan: (p) => ({
      living: "standard",
      monthlyInvest: monthlyShare(p, hasEmergencyFund(p) ? 0.12 : 0.08),
      monthlyDeposit: hasEmergencyFund(p) ? 0 : monthlyShare(p, 0.04),
      allocation: { bond: 0, worldIndex: 1, domesticIndex: 0, growthStock: 0 },
    }),
  },
  cashOnly: {
    id: "cashOnly",
    label: "預金ひとすじ",
    preference: ["prudent", "neutral"],
    avoidInvesting: true,
    plan: (p) => ({ living: "standard", monthlyInvest: 0, monthlyDeposit: monthlyShare(p, 0.12) }),
  },
  panic: {
    id: "panic",
    label: "下がると売る",
    preference: ["panic", "prudent", "neutral"],
    plan: (p) =>
      p.flags.includes("panic-out")
        ? { living: "standard", monthlyInvest: 0 }
        : {
            living: "standard",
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
  gambler: {
    id: "gambler",
    label: "一発逆転",
    preference: ["risky", "scam", "neutral", "prudent"],
    plan: (p) => ({
      living: "comfortable",
      monthlyInvest: monthlyShare(p, 0.12),
      allocation: { bond: 0, worldIndex: 0, domesticIndex: 0, growthStock: 1 },
    }),
  },
};

const INVESTING_EFFECTS = new Set(["invest", "monthlyInvestAtLeast", "buyHome"]);

export function pickChoice(
  strategy: Strategy,
  choices: readonly EventChoice[],
): EventChoice | undefined {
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
}

/** 方針どおりに最後まで自動でプレイする。 */
export function playGame(seed: number, players: readonly AutoPlayer[], endAge = 70): GameState {
  let game = createGame(
    { seed, endAge },
    players.map((a) => ({
      id: a.id,
      name: STRATEGIES[a.strategy]?.label ?? a.id,
      education: a.education ?? "university",
    })),
  );
  const board = new Rng(deriveSeed(seed, "board"));
  while (!game.finished) {
    for (const auto of players) {
      const strategy = STRATEGIES[auto.strategy];
      if (!strategy) throw new Error(`方針がありません: ${auto.strategy}`);
      const player = game.players.find((p) => p.id === auto.id);
      if (!player) continue;
      game = applyAction(game, { type: "setPlan", playerId: auto.id, plan: strategy.plan(player) });
      const square = board.weighted(SQUARE_KINDS, (k) => SQUARE_WEIGHT[k]) ?? "life";
      game = applyAction(game, { type: "land", playerId: auto.id, square });
      if (game.pending[auto.id]) {
        const pending = game.pending[auto.id];
        const event = pending ? findEvent(pending.eventId) : undefined;
        const choice = event ? pickChoice(strategy, availableChoices(game, auto.id)) : undefined;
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
