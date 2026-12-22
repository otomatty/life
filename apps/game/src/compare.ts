import { type AutoPlayer, finalResult, type GameState, playGame, STRATEGIES } from "@life/engine";
import type { Setup } from "./session";

/** 振り返りで比べる5つの方針。優劣は決めつけない。 */
export const COMPARE_STRATEGY_IDS = ["steady", "cashOnly", "panic", "highRisk", "skilled"] as const;

export type CompareStrategyId = (typeof COMPARE_STRATEGY_IDS)[number];

export interface CompareRow {
  strategy: string;
  label: string;
  realNetWorth: number;
  averageHappiness: number;
  financialIndependenceAge: number | null;
  investmentProfit: number;
  scamLoss: number;
}

/** 比較用の playGame に渡す1人分。最初の職業・学歴を使う。 */
export function compareAutoPlayer(setup: Setup, strategy: string): AutoPlayer {
  const player: AutoPlayer = {
    id: "you",
    strategy,
    jobId: setup.jobId,
  };
  if (setup.education) player.education = setup.education;
  return player;
}

/** 同じ種・同じ最初の職業と学歴で、1つの方針を最後まで回す。 */
export function runCompareGame(setup: Setup, strategy: string): GameState {
  return playGame(setup.seed, [compareAutoPlayer(setup, strategy)]);
}

export function compareRowFromGame(game: GameState, strategy: string): CompareRow {
  const player = game.players[0];
  if (!player) throw new Error("比較用のプレイヤーがいません");
  const result = finalResult(game, player);
  return {
    strategy,
    label: STRATEGIES[strategy]?.label ?? strategy,
    realNetWorth: result.realNetWorth,
    averageHappiness: result.averageHappiness,
    financialIndependenceAge: result.financialIndependenceAge,
    investmentProfit: result.investmentProfit,
    scamLoss: result.scamLoss,
  };
}
