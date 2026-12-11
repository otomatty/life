import { checkJobChange, setJob } from "./career";
import { eligibleEvents, findEvent } from "./events/catalog";
import { applyEffects } from "./events/effects";
import type { EventContext, SquareKind } from "./events/types";
import { findJob } from "./jobs";
import { generateMarketPath, type MarketYear, marketYear } from "./market";
import {
  addFlag,
  type CreatePlayerOptions,
  createPlayer,
  type PlayerState,
  stageOf,
  type YearPlan,
} from "./player";
import { type Account, buy, type InvestAssetId, sell } from "./portfolio";
import { deriveSeed, Rng } from "./rng";
import { RULES_2026, type Rules } from "./rules";
import { settleYear } from "./year";

export const RULESETS: Record<string, Rules> = { "2026": RULES_2026 };

export interface GameConfig {
  seed: number;
  startAge: number;
  endAge: number;
  rules: keyof typeof RULESETS;
}

export interface PendingEvent {
  eventId: string;
  square: SquareKind;
}

export interface ResolvedEvent {
  playerId: string;
  yearIndex: number;
  eventId: string;
  choiceId: string;
  lesson: string;
  notes: string[];
  outcomes: boolean[];
}

export interface GameState {
  version: 1;
  config: GameConfig;
  yearIndex: number;
  market: MarketYear[];
  players: PlayerState[];
  /** イベント用の乱数の状態（市場とは別の流れ） */
  rngState: number;
  pending: Record<string, PendingEvent | null>;
  lastRoll: Record<string, number>;
  resolved: ResolvedEvent[];
  finished: boolean;
}

export type Trade = {
  side: "buy" | "sell";
  account: Account;
  asset: InvestAssetId;
  amount: number;
};

export type GameAction =
  | { type: "setPlan"; playerId: string; plan: Partial<YearPlan> }
  | { type: "roll"; playerId: string }
  | { type: "land"; playerId: string; square: SquareKind }
  | { type: "choose"; playerId: string; choiceId: string }
  | { type: "trade"; playerId: string; trades: readonly Trade[] }
  /** 転職する（3年に1回まで。学び直し・開業の費用がかかることがある） */
  | { type: "changeJob"; playerId: string; jobId: string }
  | { type: "endYear" };

export class GameError extends Error {}

export function createGame(
  config: Partial<GameConfig> & { seed: number },
  players: readonly CreatePlayerOptions[],
): GameState {
  const full: GameConfig = { startAge: 18, endAge: 70, rules: "2026", ...config };
  if (full.endAge <= full.startAge) throw new GameError("終了年齢は開始年齢より後にしてください");
  if (players.length === 0) throw new GameError("プレイヤーが1人以上必要です");
  for (const o of players) {
    if (o.jobId !== undefined && !findJob(o.jobId)) {
      throw new GameError(`職業が見つかりません: ${o.jobId}`);
    }
  }
  const years = full.endAge - full.startAge + 1;
  return {
    version: 1,
    config: full,
    yearIndex: 0,
    market: generateMarketPath(deriveSeed(full.seed, "market"), { years }),
    players: players.map((o) => createPlayer({ ...o, startAge: full.startAge })),
    rngState: deriveSeed(full.seed, "events"),
    pending: Object.fromEntries(players.map((o) => [o.id, null])),
    lastRoll: {},
    resolved: [],
    finished: false,
  };
}

export function rulesOf(game: GameState): Rules {
  const rules = RULESETS[game.config.rules];
  if (!rules) throw new GameError(`制度のデータがありません: ${game.config.rules}`);
  return rules;
}

export function currentMarket(game: GameState): MarketYear {
  return marketYear(game.market, game.yearIndex);
}

/** 去年の市場（プレイヤーにはニュースとして見えている）。1年目は null。 */
export function lastYearNews(game: GameState): MarketYear | null {
  return game.yearIndex > 0 ? marketYear(game.market, game.yearIndex - 1) : null;
}

export function eventContext(game: GameState): EventContext {
  return { market: currentMarket(game), news: lastYearNews(game) };
}

function playerOf(game: GameState, id: string): PlayerState {
  const player = game.players.find((p) => p.id === id);
  if (!player) throw new GameError(`プレイヤーが見つかりません: ${id}`);
  return player;
}

/**
 * ゲームを1手進める。元の状態は変えず、新しい状態を返す（Durable Objectsで検証・同期しやすくするため）。
 * 乱数の状態も GameState に入っているので、同じ操作の列からは必ず同じ結果になる。
 */
export function applyAction(state: GameState, action: GameAction): GameState {
  if (state.finished) throw new GameError("ゲームは終了しています");
  const game = structuredClone(state);
  const rng = new Rng(game.rngState);
  const rules = rulesOf(game);
  const market = currentMarket(game);
  const ctx = eventContext(game);

  switch (action.type) {
    case "setPlan": {
      const p = playerOf(game, action.playerId);
      p.plan = {
        ...p.plan,
        ...action.plan,
        allocation: { ...p.plan.allocation, ...action.plan.allocation },
      };
      if (p.plan.monthlyInvest < 0 || p.plan.monthlyDeposit < 0) {
        throw new GameError("積立額は0円以上にしてください");
      }
      break;
    }
    case "roll": {
      playerOf(game, action.playerId);
      game.lastRoll[action.playerId] = rng.int(1, 6);
      break;
    }
    case "land": {
      const p = playerOf(game, action.playerId);
      if (game.pending[p.id]) throw new GameError("先に今のイベントを選んでください");
      const candidates = eligibleEvents(p, action.square, ctx, stageOf(p.age));
      const event = rng.weighted(candidates, (e) => e.weight);
      game.pending[p.id] = event ? { eventId: event.id, square: action.square } : null;
      break;
    }
    case "choose": {
      const p = playerOf(game, action.playerId);
      const pending = game.pending[p.id];
      if (!pending) throw new GameError("選ぶイベントがありません");
      const event = findEvent(pending.eventId);
      if (!event) throw new GameError(`イベントが見つかりません: ${pending.eventId}`);
      const choice = event.choices.find((c) => c.id === action.choiceId);
      if (!choice) throw new GameError(`選択肢が見つかりません: ${action.choiceId}`);
      if (choice.available && !choice.available(p, ctx)) {
        throw new GameError("この選択肢は今は選べません");
      }
      const result = applyEffects(p, choice.effects, { market, news: ctx.news, rules, rng });
      if (event.once) addFlag(p, `event:${event.id}`);
      if (!p.lessons.includes(`${event.id}/${choice.id}`))
        p.lessons.push(`${event.id}/${choice.id}`);
      game.resolved.push({
        playerId: p.id,
        yearIndex: game.yearIndex,
        eventId: event.id,
        choiceId: choice.id,
        lesson: choice.lesson,
        notes: result.notes,
        outcomes: result.outcomes,
      });
      game.pending[p.id] = null;
      break;
    }
    case "trade": {
      const p = playerOf(game, action.playerId);
      for (const t of action.trades) {
        if (t.amount <= 0) continue;
        if (t.side === "buy") {
          // 指定した口座だけに買う。枠を超えた分や手元にないお金の分は買わない。
          const amount = Math.min(t.amount, Math.max(0, p.cash));
          const r = buy(p.portfolio, t.account, t.asset, amount, rules, p.age);
          p.cash -= r.bought;
        } else {
          const r = sell(p.portfolio, t.account, t.asset, t.amount, rules);
          p.cash += r.net;
          p.stats.taxPaid += r.tax;
        }
      }
      break;
    }
    case "changeJob": {
      const p = playerOf(game, action.playerId);
      if (!findJob(action.jobId)) throw new GameError(`職業が見つかりません: ${action.jobId}`);
      const check = checkJobChange(p, action.jobId, market.priceIndex);
      if (!check.ok) throw new GameError(check.reason ?? "転職できません");
      p.cash -= check.cost;
      setJob(p, action.jobId, check.level);
      break;
    }
    case "endYear": {
      const waiting = Object.entries(game.pending).filter(([, v]) => v !== null);
      if (waiting.length > 0) throw new GameError("イベントを選んでいないプレイヤーがいます");
      for (const p of game.players) {
        settleYear(p, { yearIndex: game.yearIndex, market, rules, rng });
      }
      game.yearIndex += 1;
      if (game.yearIndex >= game.market.length) game.finished = true;
      game.lastRoll = {};
      break;
    }
  }
  game.rngState = rng.state;
  return game;
}

/** そのプレイヤーが今選べる選択肢（画面表示用） */
export function availableChoices(game: GameState, playerId: string) {
  const p = playerOf(game, playerId);
  const pending = game.pending[playerId];
  if (!pending) return [];
  const event = findEvent(pending.eventId);
  if (!event) return [];
  const ctx = eventContext(game);
  return event.choices.filter((c) => !c.available || c.available(p, ctx));
}
