import {
  ASSET_IDS,
  ASSETS,
  BOARD,
  currentMarket,
  type Effect,
  FORK_END,
  FORK_START,
  formatYen,
  type GameState,
  type Lane,
  lastYearNews,
  type Odds,
  type OddsFactor,
  REGIME_LABEL,
  SQUARE_KINDS,
  SQUARE_LABEL,
  type SquareKind,
  type Stage,
} from "@life/engine";

export const SQUARE_MARK: Record<SquareKind, string> = {
  bonus: "収",
  expense: "出",
  life: "生",
  career: "仕",
  market: "市",
  risk: "備",
  trap: "話",
};

/** 画面用。5%刻みに丸めた百分率。 */
export function chancePercent(probability: number): number {
  return Math.round(probability * 20) * 5;
}

/** 成功の見込みの表示。ごく小さいときは「5%未満」、ほぼ確実なときは「95%以上」。 */
export function chanceLabel(probability: number): string {
  if (probability < 0.05) return "5%未満";
  const rounded = chancePercent(probability);
  if (rounded >= 100) return "95%以上";
  return `約${rounded}%`;
}

export function signedPercent(rate: number): string {
  const value = Math.round(rate * 1000) / 10;
  const body = Math.abs(value).toLocaleString("ja-JP");
  if (value > 0) return `+${body}%`;
  if (value < 0) return `−${body}%`;
  return "0%";
}

function signedPoints(delta: number): string {
  const points = Math.round(delta * 100);
  const body = `${Math.abs(points)}%`;
  if (points > 0) return `+${body}`;
  if (points < 0) return `−${body}`;
  return "0%";
}

/** 成功の見込みが何で変わるか。準備のフラグ名は出さない。 */
export function formatFactor(factor: OddsFactor): string {
  if (factor.kind === "preparation" || factor.kind === "buffer") {
    if (factor.delta !== 0) return `${factor.label} あり（${signedPoints(factor.delta)}）`;
    return `${factor.label} なし（あれば${signedPoints(factor.max)}）`;
  }
  if (factor.kind === "news" && factor.delta === 0) return "去年の景気 今は影響なし";
  return `${factor.label} ${signedPoints(factor.delta)}`;
}

export interface ShownOdds {
  base: number;
  odds?: Odds;
}

/** 選択肢の直下の chance / speculate だけ。成功・失敗の中は見ない。 */
export function shownOdds(effects: readonly Effect[]): ShownOdds[] {
  const found: ShownOdds[] = [];
  for (const effect of effects) {
    if (effect.type === "chance") {
      found.push(
        effect.odds
          ? { base: effect.probability, odds: effect.odds }
          : { base: effect.probability },
      );
    } else if (effect.type === "speculate") {
      found.push(
        effect.odds
          ? { base: effect.winProbability, odds: effect.odds }
          : { base: effect.winProbability },
      );
    }
  }
  return found;
}

export function forkSquares(stage: Stage, lane: Lane): readonly SquareKind[] {
  const area = BOARD[stage];
  if (lane === "challenge") return area.challenge;
  return area.main.slice(FORK_START, FORK_END);
}

export function countLabel(squares: readonly SquareKind[]): string {
  const counts = new Map<SquareKind, number>();
  for (const kind of squares) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  const ranked = SQUARE_KINDS.map((kind) => ({ kind, count: counts.get(kind) ?? 0 }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);
  const parts: string[] = [];
  for (const item of ranked) parts.push(`${SQUARE_LABEL[item.kind]} ${item.count}`);
  return parts.join("、");
}

export function initialOf(name: string): string {
  return Array.from(name)[0] ?? "？";
}

/** 物価だけ。今年の景気や値動きは返さない。 */
export function priceIndexNow(game: GameState): number {
  return currentMarket(game).priceIndex;
}

/** 去年のニュース。今年の景気や値動きは含めない。 */
export function lastYearLines(game: GameState): { regime: string; returns: string[] } | null {
  const news = lastYearNews(game);
  if (!news) return null;
  const returns: string[] = [];
  for (const id of ASSET_IDS) {
    const asset = ASSETS[id];
    returns.push(`${asset.name} ${signedPercent(news.returns[id])}`);
  }
  return { regime: REGIME_LABEL[news.regime], returns };
}

export function cashChangeText(delta: number): string {
  if (delta === 0) return "現金の増減はありません。";
  if (delta > 0) return `現金が${formatYen(delta)}増えました。`;
  return `現金が${formatYen(Math.abs(delta))}減りました。`;
}

export function outcomesText(outcomes: readonly boolean[]): string {
  if (outcomes.length === 0) return "";
  const labels = outcomes.map((ok) => (ok ? "当たり" : "外れ"));
  const first = labels[0];
  if (labels.length === 1) return first ?? "";
  return labels.map((label, index) => `${index + 1}回目は${label}`).join("、");
}
