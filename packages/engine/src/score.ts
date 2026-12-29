import { type GameState, rulesOf } from "./game";
import { type Yen, yen } from "./money";
import { estimatePension } from "./pension";
import {
  HAPPINESS_FACTORS,
  type HappinessFactor,
  type HappinessFactorId,
  type PlayerState,
} from "./player";
import { investmentProfit } from "./portfolio";

/** 生活費の何年分の金融資産があれば「経済的に自立した」とみなすか（年4%の取り崩しの目安） */
export const FI_MULTIPLE = 25;

export interface FinalResult {
  playerId: string;
  name: string;
  netWorth: Yen;
  /** 開始時点の物価に直した純資産 */
  realNetWorth: Yen;
  /** 本人の年金の年額（開始時点の物価、手取りの目安） */
  realPensionAnnual: Yen;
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

/** 最終スコアの内訳。合計を四捨五入すると score になる。点数の計算そのものは変えない。 */
export interface ScoreBreakdown {
  /** 実質の純資産から出した点数（10万円で1点） */
  wealth: number;
  /** 平均の幸福度から出した点数 */
  happiness: number;
  /** 経済的自立に届いた早さの点数 */
  independence: number;
  score: number;
}

function averageHappinessOf(p: PlayerState): number {
  return p.history.length > 0
    ? p.history.reduce((s, r) => s + r.happiness, 0) / p.history.length
    : p.happiness;
}

/** これまでの決算で幸福度が動いた分を、要素ごとに合計する。 */
export function happinessTotals(p: PlayerState): HappinessFactor[] {
  const totals = new Map<HappinessFactorId, number>();
  for (const report of p.history) {
    for (const { id, amount } of report.happinessFactors) {
      totals.set(id, (totals.get(id) ?? 0) + amount);
    }
  }
  return HAPPINESS_FACTORS.flatMap((id) => {
    const amount = totals.get(id) ?? 0;
    return amount === 0 ? [] : [{ id, amount }];
  });
}

/**
 * 最終スコアの内訳を返す。finalResult と同じ計算を使い、食い違わないようにする。
 */
export function scoreBreakdown(game: GameState, p: PlayerState): ScoreBreakdown {
  const last = p.history[p.history.length - 1];
  const realNetWorth = last?.realNetWorth ?? 0;
  const averageHappiness = averageHappinessOf(p);
  const fiAge = financialIndependenceAge(p);
  const independence = fiAge === null ? 0 : (game.config.endAge - fiAge) * 30;
  const wealth = realNetWorth / 100_000;
  const happiness = averageHappiness * 10;
  return {
    wealth,
    happiness,
    independence,
    score: Math.round(wealth + happiness + independence),
  };
}

/**
 * 最終スコア（暫定）。お金だけでなく幸福度と「自由になれた早さ」も評価し、
 * 一発勝負の賭けや極端な節約が有利になりすぎないようにする。
 */
export function finalResult(game: GameState, p: PlayerState): FinalResult {
  const last = p.history[p.history.length - 1];
  const realNetWorth = last?.realNetWorth ?? 0;
  const averageHappiness = averageHappinessOf(p);
  const fiAge = financialIndependenceAge(p);
  const breakdown = scoreBreakdown(game, p);
  const priceIndex = last ? (game.market[last.yearIndex]?.priceIndex ?? 1) : 1;
  return {
    playerId: p.id,
    name: p.name,
    netWorth: last?.netWorth ?? 0,
    realNetWorth: yen(realNetWorth),
    realPensionAnnual: yen(
      estimatePension(
        p,
        rulesOf(game),
        p.career.pensionStartedAt ?? p.plan.pensionStartAge,
        priceIndex,
      ) / priceIndex,
    ),
    averageHappiness: Math.round(averageHappiness * 10) / 10,
    financialIndependenceAge: fiAge,
    scamLoss: p.stats.scamLoss,
    investmentProfit: investmentProfit(p.portfolio) + p.stats.speculationGain,
    interestPaid: p.stats.interestPaid,
    taxPaid: p.stats.taxPaid,
    score: breakdown.score,
  };
}

export function ranking(game: GameState): FinalResult[] {
  return game.players.map((p) => finalResult(game, p)).sort((a, b) => b.score - a.score);
}
