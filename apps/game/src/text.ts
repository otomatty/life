import {
  ASSET_IDS,
  ASSETS,
  BOARD,
  type Effect,
  type EffectContext,
  effectiveProbability,
  FORK_END,
  FORK_START,
  formatYen,
  type GameState,
  INVEST_ASSET_IDS,
  type InvestAssetId,
  type Lane,
  lastYearNews,
  type Odds,
  type OddsFactor,
  oddsFactors,
  type PlayerState,
  playerAtOdds,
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
  /** 選択肢の効果の何番目か */
  index: number;
  base: number;
  odds?: Odds;
}

/** 選択肢の直下の chance / speculate だけ。成功・失敗の中は見ない。 */
export function shownOdds(effects: readonly Effect[]): ShownOdds[] {
  const found: ShownOdds[] = [];
  for (const [index, effect] of effects.entries()) {
    if (effect.type === "chance") {
      found.push(
        effect.odds
          ? { index, base: effect.probability, odds: effect.odds }
          : { index, base: effect.probability },
      );
    } else if (effect.type === "speculate") {
      found.push(
        effect.odds
          ? { index, base: effect.winProbability, odds: effect.odds }
          : { index, base: effect.winProbability },
      );
    }
  }
  return found;
}

/** その効果が起きると、困るだけのもの。 */
function isBadEffect(effect: Effect): boolean {
  switch (effect.type) {
    case "cash":
      return effect.amount < 0;
    case "cashRatioOfGross":
      return effect.ratio < 0;
    case "insuredLoss":
    case "lose":
      return true;
    case "salary":
      return effect.ratio < 1;
    case "level":
      return effect.delta < 0;
    case "happiness":
      return effect.amount < 0;
    default:
      return false;
  }
}

/**
 * 困ったことが起きるかもしれない抽選なら、悪いほうの枝を返す。
 * 片方の枝が空で、もう片方が悪い効果だけのもの。それ以外は null。
 */
export function troubleBranch(effect: Effect): "success" | "failure" | null {
  if (effect.type !== "chance") return null;
  const { success, failure } = effect;
  if (failure.length === 0 && success.length > 0 && success.every(isBadEffect)) return "success";
  if (success.length === 0 && failure.length > 0 && failure.every(isBadEffect)) return "failure";
  return null;
}

export interface ChanceView {
  /** true なら probability は「困ったことが起きる」確率。false なら成功の確率。 */
  trouble: boolean;
  probability: number;
  factors: OddsFactor[];
}

/** 見込みの1行。 */
export function chanceText({ trouble, probability }: ChanceView): string {
  const lead = trouble ? "困ったことが起きる見込み" : "成功の見込み";
  return `${lead} ${chanceLabel(probability)}`;
}

/** 画面に出す見込みと内訳。先に払うお金があるときは、払ったあとの状態で計算する。 */
export function chanceViews(
  p: PlayerState,
  effects: readonly Effect[],
  ctx: Pick<EffectContext, "market" | "rules" | "news">,
): ChanceView[] {
  const { priceIndex } = ctx.market;
  return shownOdds(effects).map(({ index, base, odds }) => {
    const at = playerAtOdds(p, effects, index, ctx);
    const pays = effects.slice(0, index).some((e) => e.type === "cash" && e.amount < 0);
    const factors = oddsFactors(at, ctx.news, priceIndex, odds).map((factor) =>
      pays && factor.kind === "buffer"
        ? { ...factor, label: `払ったあとに残る、${factor.label}` }
        : factor,
    );
    const probability = effectiveProbability(at, ctx.news, priceIndex, base, odds);
    const effect = effects[index];
    const branch = effect ? troubleBranch(effect) : null;
    if (branch === "failure") {
      // 悪いことは抽選が外れた側で起きるので、確率も上乗せの向きも逆にする。
      return {
        trouble: true,
        probability: 1 - probability,
        factors: factors.map((f) => ({ ...f, delta: 0 - f.delta, max: 0 - f.max })),
      };
    }
    return { trouble: branch !== null, probability, factors };
  });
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

function outcomeLabel(effect: Effect, ok: boolean): string {
  const branch = troubleBranch(effect);
  if (branch === null) return ok ? "当たり" : "外れ";
  return (branch === "success") === ok ? "困ったことが起きた" : "困ったことは起きなかった";
}

/**
 * outcomes を選択肢の抽選と順に対応づけて、言葉にする。
 * 数が合わないときは null（間違った言葉を出さないため）。
 */
function outcomeLabels(effects: readonly Effect[], outcomes: readonly boolean[]): string[] | null {
  const labels: string[] = [];
  let matched = true;
  const walk = (list: readonly Effect[]): void => {
    for (const effect of list) {
      if (effect.type !== "chance" && effect.type !== "speculate") continue;
      const ok = outcomes[labels.length];
      if (ok === undefined) {
        matched = false;
        return;
      }
      labels.push(outcomeLabel(effect, ok));
      if (effect.type === "chance") walk(ok ? effect.success : effect.failure);
    }
  };
  walk(effects);
  return matched && labels.length === outcomes.length ? labels : null;
}

/** 抽選の結果。effects は選んだ選択肢の効果（見つからなければ何も出さない）。 */
export function outcomesText(
  effects: readonly Effect[] | undefined,
  outcomes: readonly boolean[],
): string {
  const labels = effects ? outcomeLabels(effects, outcomes) : null;
  if (!labels) return "";
  if (labels.length <= 1) return labels[0] ?? "";
  return labels.map((label, index) => `${index + 1}回目は${label}`).join("、");
}

/** 積立の配分の％。すべて0のときは、エンジンと同じく全世界株式だけを買う。 */
export function allocationPercents(
  allocation: Record<InvestAssetId, number>,
): Record<InvestAssetId, number> {
  let sum = 0;
  for (const id of INVEST_ASSET_IDS) sum += allocation[id];
  const percent = (id: InvestAssetId): number => {
    if (sum > 0) return Math.round((allocation[id] / sum) * 100);
    return id === "worldIndex" ? 100 : 0;
  };
  return {
    bond: percent("bond"),
    worldIndex: percent("worldIndex"),
    domesticIndex: percent("domesticIndex"),
    growthStock: percent("growthStock"),
  };
}

export function allocationHint(allocation: Record<InvestAssetId, number>): string {
  if (INVEST_ASSET_IDS.some((id) => allocation[id] > 0)) return "合計から割合に直して使います。";
  return `割合がすべて0のときは、${ASSETS.worldIndex.name}だけを買います。買いたくないときは、毎月の積立を0にしてください。`;
}
