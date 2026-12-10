import { Rng } from "./rng";

/**
 * 架空の市場。実在の銘柄・商品は扱わない。
 * 数値は学習用の目安であり、将来の運用成績を示すものではない。
 */
export const ASSET_IDS = ["deposit", "bond", "worldIndex", "domesticIndex", "growthStock"] as const;
export type AssetId = (typeof ASSET_IDS)[number];

export interface AssetInfo {
  id: AssetId;
  name: string;
  short: string;
  /** NISAのつみたて投資枠で買えるか（長期・積立・分散に向く商品だけ） */
  tsumitateEligible: boolean;
  /** NISAの成長投資枠で買えるか */
  growthEligible: boolean;
  description: string;
}

export const ASSETS: Record<AssetId, AssetInfo> = {
  deposit: {
    id: "deposit",
    name: "定期預金",
    short: "預金",
    tsumitateEligible: false,
    growthEligible: false,
    description: "元本は減らないが、増え方は金利しだい。物価が上がると実質的には目減りする。",
  },
  bond: {
    id: "bond",
    name: "債券ファンド",
    short: "債券",
    tsumitateEligible: true,
    growthEligible: true,
    description: "値動きは小さめ。株が下がる年に下支えになりやすい。",
  },
  worldIndex: {
    id: "worldIndex",
    name: "全世界株式インデックス",
    short: "全世界株",
    tsumitateEligible: true,
    growthEligible: true,
    description: "世界中の会社にまとめて投資する。上下はあるが、長く持つほど均されやすい。",
  },
  domesticIndex: {
    id: "domesticIndex",
    name: "国内株式インデックス",
    short: "国内株",
    tsumitateEligible: true,
    growthEligible: true,
    description: "国内の会社にまとめて投資する。国内の景気の影響を強く受ける。",
  },
  growthStock: {
    id: "growthStock",
    name: "話題の成長株（架空）",
    short: "成長株",
    tsumitateEligible: false,
    growthEligible: true,
    description: "1社に集中する。大きく増えることも、大きく減ることもある。",
  },
};

export const REGIMES = ["boom", "normal", "recession", "crisis"] as const;
export type Regime = (typeof REGIMES)[number];

export const REGIME_LABEL: Record<Regime, string> = {
  boom: "好景気",
  normal: "ふつう",
  recession: "景気後退",
  crisis: "金融危機",
};

/** 景気の移り変わり（行: 今年、列: 来年）。危機は長続きせず、回復に向かいやすい。 */
const TRANSITION: Record<Regime, Record<Regime, number>> = {
  boom: { boom: 0.45, normal: 0.43, recession: 0.09, crisis: 0.03 },
  normal: { boom: 0.22, normal: 0.6, recession: 0.13, crisis: 0.05 },
  recession: { boom: 0.15, normal: 0.45, recession: 0.3, crisis: 0.1 },
  crisis: { boom: 0.35, normal: 0.35, recession: 0.3, crisis: 0 },
};

interface ReturnModel {
  mean: number;
  vol: number;
}

/** 景気ごとの年間リターンの平均とばらつき */
const RETURNS: Record<Regime, Record<Exclude<AssetId, "deposit">, ReturnModel>> = {
  boom: {
    bond: { mean: 0.005, vol: 0.03 },
    worldIndex: { mean: 0.19, vol: 0.1 },
    domesticIndex: { mean: 0.19, vol: 0.12 },
    growthStock: { mean: 0.36, vol: 0.42 },
  },
  normal: {
    bond: { mean: 0.015, vol: 0.03 },
    worldIndex: { mean: 0.08, vol: 0.11 },
    domesticIndex: { mean: 0.065, vol: 0.13 },
    growthStock: { mean: 0.07, vol: 0.4 },
  },
  recession: {
    bond: { mean: 0.03, vol: 0.03 },
    worldIndex: { mean: -0.06, vol: 0.12 },
    domesticIndex: { mean: -0.08, vol: 0.13 },
    growthStock: { mean: -0.2, vol: 0.38 },
  },
  crisis: {
    bond: { mean: 0.04, vol: 0.04 },
    worldIndex: { mean: -0.28, vol: 0.1 },
    domesticIndex: { mean: -0.3, vol: 0.12 },
    growthStock: { mean: -0.45, vol: 0.25 },
  },
};

const INFLATION: Record<Regime, ReturnModel> = {
  boom: { mean: 0.025, vol: 0.01 },
  normal: { mean: 0.015, vol: 0.008 },
  recession: { mean: 0.003, vol: 0.008 },
  crisis: { mean: -0.003, vol: 0.01 },
};

/** 政策金利の目安。住宅ローンの変動金利や預金金利の基準になる。 */
const POLICY_RATE_DRIFT: Record<Regime, number> = {
  boom: 0.0025,
  normal: 0,
  recession: -0.0025,
  crisis: -0.005,
};

export interface MarketYear {
  index: number;
  regime: Regime;
  returns: Record<AssetId, number>;
  inflation: number;
  policyRate: number;
  /** 物価の累積（開始年=1）。実質の資産額を出すのに使う。 */
  priceIndex: number;
}

export interface MarketPathOptions {
  years: number;
  initialRegime?: Regime;
  initialPolicyRate?: number;
}

/** 開始時に全年数ぶんの市場を作る。全員が同じ景気を体験し、比較シミュレーションにも同じ道筋を使う。 */
export function generateMarketPath(seed: number, options: MarketPathOptions): MarketYear[] {
  const rng = new Rng(seed);
  const path: MarketYear[] = [];
  let regime: Regime = options.initialRegime ?? "normal";
  let policyRate = options.initialPolicyRate ?? 0.005;
  let priceIndex = 1;
  // 大きな株は同じ方向に動きやすい。共通の要因を混ぜて相関を作る。
  for (let i = 0; i < options.years; i++) {
    if (i > 0) regime = nextRegime(regime, rng);
    const common = rng.normal();
    const model = RETURNS[regime];
    const draw = (m: ReturnModel, weight: number): number =>
      Math.max(
        -0.95,
        m.mean + m.vol * (weight * common + Math.sqrt(1 - weight * weight) * rng.normal()),
      );
    policyRate = Math.min(
      0.06,
      Math.max(0, policyRate + POLICY_RATE_DRIFT[regime] + rng.normal() * 0.002),
    );
    const inflation = INFLATION[regime].mean + INFLATION[regime].vol * rng.normal();
    priceIndex *= 1 + inflation;
    path.push({
      index: i,
      regime,
      returns: {
        deposit: Math.max(0.0001, policyRate * 0.6),
        bond: draw(model.bond, -0.2),
        worldIndex: draw(model.worldIndex, 0.85),
        domesticIndex: draw(model.domesticIndex, 0.8),
        growthStock: draw(model.growthStock, 0.5),
      },
      inflation,
      policyRate,
      priceIndex,
    });
  }
  return path;
}

function nextRegime(current: Regime, rng: Rng): Regime {
  const row = TRANSITION[current];
  return rng.weighted(REGIMES, (r) => row[r]) ?? "normal";
}

export function marketYear(path: readonly MarketYear[], index: number): MarketYear {
  const year = path[index];
  if (!year) throw new RangeError(`市場データがありません: ${index}年目`);
  return year;
}
