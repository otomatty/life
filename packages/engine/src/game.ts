import { advance, type BoardPosition, isLane, type Lane, squareAt } from "./board";
import { checkJobChange, setJob } from "./career";
import { eligibleEvents, findEvent } from "./events/catalog";
import { applyEffects } from "./events/effects";
import type { EventContext, SquareKind } from "./events/types";
import { findJob } from "./jobs";
import { generateMarketPath, type MarketYear, marketYear } from "./market";
import { yen } from "./money";
import { isPensionStartAge } from "./pension";
import {
  addFlag,
  type CreatePlayerOptions,
  createPlayer,
  type PlayerState,
  stageOf,
  type YearPlan,
} from "./player";
import { type Account, buy, type InvestAssetId, rollNisaYear, sell } from "./portfolio";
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
  /** プレイヤーごとのコマの位置 */
  positions: Record<string, BoardPosition>;
  /**
   * プレイヤーごとのサイコロの乱数の状態。
   * イベント用の rngState とは別なので、選んだ選択肢が違っても目は変わらない。
   */
  diceState: Record<string, number>;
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
  | { type: "roll"; playerId: string; lane?: Lane }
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
    // "__proto__" は、IDごとの表（positions など）のキーとして正しく扱えない
    if (o.id === "__proto__") throw new GameError(`使えないIDです: ${o.id}`);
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
    positions: Object.fromEntries(
      players.map((o) => [
        o.id,
        { stage: stageOf(full.startAge), index: 0, lane: "steady" as const },
      ]),
    ),
    // 並び順は先頭を0とする。同じ種・同じ順なら、選択が違っても毎年同じ目が出る。
    diceState: Object.fromEntries(
      players.map((o, index) => [o.id, deriveSeed(full.seed, `dice:${index}`)]),
    ),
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
  return { market: currentMarket(game), news: lastYearNews(game), rules: rulesOf(game) };
}

function playerOf(game: GameState, id: string): PlayerState {
  const player = game.players.find((p) => p.id === id);
  if (!player) throw new GameError(`プレイヤーが見つかりません: ${id}`);
  return player;
}

function assertNonNegativeFinite(value: unknown, message: string): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new GameError(message);
  }
}

/** 通信で来た道の指定。省略は undefined。それ以外で道でない値は拒否する。 */
function requestedLane(lane: unknown): Lane | undefined {
  if (lane === undefined) return undefined;
  if (isLane(lane)) return lane;
  throw new GameError("道の指定が正しくありません");
}

/** 止まったマスからイベントを1つ引いて、pending に入れる。 */
function drawEvent(game: GameState, rng: Rng, player: PlayerState, square: SquareKind): void {
  const candidates = eligibleEvents(player, square, eventContext(game), stageOf(player.age));
  const event = rng.weighted(candidates, (e) => e.weight);
  game.pending[player.id] = event ? { eventId: event.id, square } : null;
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
      const patch = action.plan;
      if (patch.monthlyInvest !== undefined) {
        assertNonNegativeFinite(patch.monthlyInvest, "積立額は0円以上にしてください");
      }
      if (patch.monthlyDeposit !== undefined) {
        assertNonNegativeFinite(patch.monthlyDeposit, "積立額は0円以上にしてください");
      }
      if (patch.pensionStartAge !== undefined && !isPensionStartAge(patch.pensionStartAge, rules)) {
        const { earliestStartAge, latestStartAge } = rules.pension;
        throw new GameError(
          `年金の受け取りを始める年齢は${earliestStartAge}〜${latestStartAge}歳の整数にしてください`,
        );
      }
      if (patch.allocation) {
        for (const value of Object.values(patch.allocation)) {
          assertNonNegativeFinite(value, "配分は0以上の数にしてください");
        }
      }
      p.plan = {
        ...p.plan,
        ...patch,
        pensionStartAge: patch.pensionStartAge ?? p.plan.pensionStartAge,
        allocation: { ...p.plan.allocation, ...patch.allocation },
      };
      if (patch.monthlyInvest !== undefined) p.plan.monthlyInvest = yen(patch.monthlyInvest);
      if (patch.monthlyDeposit !== undefined) p.plan.monthlyDeposit = yen(patch.monthlyDeposit);
      break;
    }
    case "roll": {
      const p = playerOf(game, action.playerId);
      const lane = requestedLane(action.lane);
      if (game.pending[p.id]) throw new GameError("先に今のイベントを選んでください");
      if (Object.hasOwn(game.lastRoll, p.id))
        throw new GameError("今年はもうサイコロを振っています");
      const diceSeed = game.diceState[p.id];
      if (diceSeed === undefined) throw new GameError("サイコロの状態がありません");
      const position = game.positions[p.id];
      if (!position) throw new GameError("コマの位置がありません");
      const dice = new Rng(diceSeed);
      const steps = dice.int(1, 6);
      game.diceState[p.id] = dice.state;
      game.lastRoll[p.id] = steps;
      const next = advance(position, steps, lane ?? position.lane);
      game.positions[p.id] = next;
      drawEvent(game, rng, p, squareAt(next));
      break;
    }
    case "land": {
      // 止まったマスを直接指定する。テストとバランスの確認用で、コマの位置は変えない。
      // 対戦のサーバーでは受け付けないこと（好きなマスに止まれると、サイコロで進む意味がなくなる）。
      const p = playerOf(game, action.playerId);
      if (game.pending[p.id]) throw new GameError("先に今のイベントを選んでください");
      drawEvent(game, rng, p, action.square);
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
        if (typeof t.amount !== "number" || !Number.isFinite(t.amount)) {
          throw new GameError("売買の金額が正しくありません");
        }
        const amount = yen(t.amount);
        if (amount <= 0) continue;
        if (t.side === "buy") {
          // 指定した口座だけに買う。枠を超えた分や手元にないお金の分は買わない。
          const spend = Math.min(amount, Math.max(0, p.cash));
          const r = buy(p.portfolio, t.account, t.asset, spend, rules, p.age);
          p.cash -= r.bought;
        } else {
          const r = sell(p.portfolio, t.account, t.asset, amount, rules);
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
      if (game.yearIndex >= game.market.length) {
        game.finished = true;
      } else {
        for (const p of game.players) {
          // 次の年の計画・手動の売買・イベントより前に、年間枠を切り替える。
          rollNisaYear(p.portfolio, game.yearIndex);
          const stage = stageOf(p.age);
          const pos = game.positions[p.id];
          if (pos && pos.stage !== stage) {
            game.positions[p.id] = { stage, index: 0, lane: "steady" };
          }
        }
      }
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
