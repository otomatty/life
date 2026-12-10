import type { GameState } from "./game";
import { type Yen, yen } from "./money";
import type { PlayerState } from "./player";
import { investmentProfit } from "./portfolio";

/** 生活費の何年分の金融資産があれば「経済的に自立した」とみなすか（年4%の取り崩しの目安） */
export const FI_MULTIPLE = 25;

export interface FinalResult {
  playerId: string;
  name: string;
  netWorth: Yen;
  /** 開始時点の物価に直した純資産 */
  realNetWorth: Yen;
  averageHappiness: number;
  /** 金融資産が生活費の25年分に届いた年齢。届かなければ null。 */
  financialIndependenceAge: number | null;
  scamLoss: Yen;
  /** 投資の損益（税引後）と、暗号資産・FXなどの勝負の損益の合計 */
  investmentProfit: Yen;
  interestPaid: Yen;
  taxPaid: Yen;
  score: number;
}

export function financialIndependenceAge(p: PlayerState): number | null {
  for (const r of p.history) {
    if (r.livingCost > 0 && r.financialAssets >= r.livingCost * FI_MULTIPLE) return r.age;
  }
  return null;
}

/**
 * 最終スコア（暫定）。お金だけでなく幸福度と「自由になれた早さ」も評価し、
 * 一発勝負の賭けや極端な節約が有利になりすぎないようにする。
 */
export function finalResult(game: GameState, p: PlayerState): FinalResult {
  const last = p.history[p.history.length - 1];
  const realNetWorth = last?.realNetWorth ?? 0;
  const averageHappiness =
    p.history.length > 0
      ? p.history.reduce((s, r) => s + r.happiness, 0) / p.history.length
      : p.happiness;
  const fiAge = financialIndependenceAge(p);
  const fiBonus = fiAge === null ? 0 : (game.config.endAge - fiAge) * 30;
  const score = Math.round(realNetWorth / 100_000 + averageHappiness * 10 + fiBonus);
  return {
    playerId: p.id,
    name: p.name,
    netWorth: last?.netWorth ?? 0,
    realNetWorth: yen(realNetWorth),
    averageHappiness: Math.round(averageHappiness * 10) / 10,
    financialIndependenceAge: fiAge,
    scamLoss: p.stats.scamLoss,
    investmentProfit: investmentProfit(p.portfolio) + p.stats.speculationGain,
    interestPaid: p.stats.interestPaid,
    taxPaid: p.stats.taxPaid,
    score,
  };
}

export function ranking(game: GameState): FinalResult[] {
  return game.players.map((p) => finalResult(game, p)).sort((a, b) => b.score - a.score);
}
