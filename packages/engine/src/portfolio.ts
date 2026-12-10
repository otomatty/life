import { ASSETS, type AssetId, type MarketYear } from "./market";
import { type Yen, yen } from "./money";
import type { Rules } from "./rules";

/** 預金以外の投資商品 */
export type InvestAssetId = Exclude<AssetId, "deposit">;
export const INVEST_ASSET_IDS: readonly InvestAssetId[] = [
  "bond",
  "worldIndex",
  "domesticIndex",
  "growthStock",
];

/** 口座。NISAは「つみたて投資枠」と「成長投資枠」を分けて持つ。 */
export type Account = "tsumitate" | "growth" | "taxable";
export const ACCOUNTS: readonly Account[] = ["tsumitate", "growth", "taxable"];

export const ACCOUNT_LABEL: Record<Account, string> = {
  tsumitate: "NISA つみたて投資枠",
  growth: "NISA 成長投資枠",
  taxable: "課税口座（特定口座）",
};

export interface Position {
  value: Yen;
  /** 買ったときの金額の合計（簿価） */
  cost: Yen;
}

export interface Portfolio {
  /** 定期預金。普通預金（生活費の口座）はプレイヤーの cash で持つ。 */
  deposit: Yen;
  positions: Record<Account, Record<InvestAssetId, Position>>;
  /** これまでに投資に入れたお金と、売って受け取ったお金（運用の損益を出すため） */
  flows: { bought: Yen; soldNet: Yen };
  nisa: {
    /** 年間枠の使用状況（年が変わったら0に戻す） */
    year: number;
    tsumitateUsed: Yen;
    growthUsed: Yen;
    /** 今年売って空いた簿価。生涯枠に戻るのは翌年から。 */
    freedThisYear: Yen;
    growthFreedThisYear: Yen;
  };
}

function emptyPositions(): Record<InvestAssetId, Position> {
  return {
    bond: { value: 0, cost: 0 },
    worldIndex: { value: 0, cost: 0 },
    domesticIndex: { value: 0, cost: 0 },
    growthStock: { value: 0, cost: 0 },
  };
}

export function createPortfolio(): Portfolio {
  return {
    deposit: 0,
    positions: { tsumitate: emptyPositions(), growth: emptyPositions(), taxable: emptyPositions() },
    flows: { bought: 0, soldNet: 0 },
    nisa: { year: 0, tsumitateUsed: 0, growthUsed: 0, freedThisYear: 0, growthFreedThisYear: 0 },
  };
}

function sumBy(positions: Record<InvestAssetId, Position>, key: keyof Position): Yen {
  let total = 0;
  for (const id of INVEST_ASSET_IDS) total += positions[id][key];
  return total;
}

export function accountValue(p: Portfolio, account: Account): Yen {
  return sumBy(p.positions[account], "value");
}

export function investedValue(p: Portfolio): Yen {
  return accountValue(p, "tsumitate") + accountValue(p, "growth") + accountValue(p, "taxable");
}

export function totalFinancialAssets(p: Portfolio): Yen {
  return p.deposit + investedValue(p);
}

/** 年が変わったら年間枠を戻し、前年に売った分の生涯枠を復活させる。 */
export function rollNisaYear(p: Portfolio, yearIndex: number): void {
  if (p.nisa.year === yearIndex) return;
  p.nisa = {
    year: yearIndex,
    tsumitateUsed: 0,
    growthUsed: 0,
    freedThisYear: 0,
    growthFreedThisYear: 0,
  };
}

export interface NisaRoom {
  tsumitate: Yen;
  growth: Yen;
  lifetime: Yen;
}

/** 今年あといくらNISAで買えるか */
export function nisaRoom(p: Portfolio, rules: Rules): NisaRoom {
  const nisaCost = sumBy(p.positions.tsumitate, "cost") + sumBy(p.positions.growth, "cost");
  const growthCost = sumBy(p.positions.growth, "cost");
  const lifetime = Math.max(0, rules.nisa.lifetime - nisaCost - p.nisa.freedThisYear);
  const growthLifetime = Math.max(
    0,
    rules.nisa.growthLifetime - growthCost - p.nisa.growthFreedThisYear,
  );
  return {
    tsumitate: Math.min(lifetime, Math.max(0, rules.nisa.tsumitateAnnual - p.nisa.tsumitateUsed)),
    growth: Math.min(
      lifetime,
      growthLifetime,
      Math.max(0, rules.nisa.growthAnnual - p.nisa.growthUsed),
    ),
    lifetime,
  };
}

export interface BuyResult {
  /** 実際に買えた金額 */
  bought: Yen;
  /** 枠や対象外で買えなかった金額 */
  rejected: Yen;
}

export function canHold(account: Account, asset: InvestAssetId): boolean {
  if (account === "tsumitate") return ASSETS[asset].tsumitateEligible;
  if (account === "growth") return ASSETS[asset].growthEligible;
  return true;
}

/** 商品を買う。NISAは年間枠・生涯枠・対象商品の範囲で買い、残りは rejected で返す。 */
export function buy(
  p: Portfolio,
  account: Account,
  asset: InvestAssetId,
  amount: Yen,
  rules: Rules,
  age: number,
): BuyResult {
  const want = Math.max(0, yen(amount));
  if (want === 0) return { bought: 0, rejected: 0 };
  let limit = want;
  if (account !== "taxable") {
    if (age < rules.nisa.minAge || !canHold(account, asset)) return { bought: 0, rejected: want };
    const room = nisaRoom(p, rules);
    limit = Math.min(want, account === "tsumitate" ? room.tsumitate : room.growth);
  }
  const position = p.positions[account][asset];
  position.value += limit;
  position.cost += limit;
  p.flows.bought += limit;
  if (account === "tsumitate") p.nisa.tsumitateUsed += limit;
  if (account === "growth") p.nisa.growthUsed += limit;
  return { bought: limit, rejected: want - limit };
}

export interface SellResult {
  /** 売れた金額（税引前） */
  proceeds: Yen;
  realizedGain: Yen;
  tax: Yen;
  /** 手元に入る金額 */
  net: Yen;
}

/** 商品を売る。課税口座の利益には税がかかり、NISAは非課税。損失の繰越は簡易モデルでは扱わない。 */
export function sell(
  p: Portfolio,
  account: Account,
  asset: InvestAssetId,
  amount: Yen,
  rules: Rules,
): SellResult {
  const position = p.positions[account][asset];
  const proceeds = Math.min(position.value, Math.max(0, yen(amount)));
  if (proceeds === 0 || position.value === 0) {
    return { proceeds: 0, realizedGain: 0, tax: 0, net: 0 };
  }
  const ratio = proceeds / position.value;
  const costPortion = proceeds === position.value ? position.cost : yen(position.cost * ratio);
  position.value -= proceeds;
  position.cost -= costPortion;
  if (position.value <= 0) {
    position.value = 0;
    position.cost = 0;
  }
  const realizedGain = proceeds - costPortion;
  let tax = 0;
  if (account === "taxable") {
    tax = realizedGain > 0 ? yen(realizedGain * rules.capitalGainsTaxRate) : 0;
  } else {
    p.nisa.freedThisYear += costPortion;
    if (account === "growth") p.nisa.growthFreedThisYear += costPortion;
  }
  p.flows.soldNet += proceeds - tax;
  return { proceeds, realizedGain, tax, net: proceeds - tax };
}

/** 運用の損益（税引後）。今の評価額＋売って受け取った額−入れた額。 */
export function investmentProfit(p: Portfolio): Yen {
  return investedValue(p) + p.flows.soldNet - p.flows.bought;
}

/** すべての口座から売って、必要な手取り額をできるだけ用意する。課税口座→NISAの順に売る。 */
export function raiseCash(p: Portfolio, needed: Yen, rules: Rules): { net: Yen; tax: Yen } {
  let net = 0;
  let tax = 0;
  const order: readonly Account[] = ["taxable", "growth", "tsumitate"];
  for (const account of order) {
    for (const asset of INVEST_ASSET_IDS) {
      const remaining = needed - net;
      if (remaining <= 0) return { net, tax };
      const position = p.positions[account][asset];
      if (position.value <= 0) continue;
      // 税で目減りする分を見込んで少し多めに売る
      const gross = Math.min(position.value, yen(remaining / (1 - rules.capitalGainsTaxRate)));
      const result = sell(p, account, asset, gross, rules);
      net += result.net;
      tax += result.tax;
    }
  }
  return { net, tax };
}

export interface ReturnsResult {
  investmentGain: Yen;
  depositInterest: Yen;
  depositTax: Yen;
}

/** 1年分の値動きを反映する。預金の利息には20.315%が源泉徴収される。 */
export function applyMarketReturns(p: Portfolio, market: MarketYear, rules: Rules): ReturnsResult {
  let investmentGain = 0;
  for (const account of ACCOUNTS) {
    for (const asset of INVEST_ASSET_IDS) {
      const position = p.positions[account][asset];
      if (position.value === 0) continue;
      const next = Math.max(0, yen(position.value * (1 + market.returns[asset])));
      investmentGain += next - position.value;
      position.value = next;
    }
  }
  const depositInterest = yen(p.deposit * market.returns.deposit);
  const depositTax = yen(depositInterest * rules.capitalGainsTaxRate);
  p.deposit += depositInterest - depositTax;
  return { investmentGain, depositInterest, depositTax };
}
