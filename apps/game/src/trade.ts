import {
  ACCOUNT_LABEL,
  ACCOUNTS,
  type Account,
  ASSETS,
  canHold,
  INVEST_ASSET_IDS,
  type InvestAssetId,
  nisaRoom,
  type PlayerState,
  type Rules,
  type Trade,
  type Yen,
} from "@life/engine";

export interface HoldingRow {
  account: Account;
  accountLabel: string;
  asset: InvestAssetId;
  assetName: string;
  value: Yen;
  cost: Yen;
  gain: Yen;
}

export function holdingRows(player: PlayerState): HoldingRow[] {
  const rows: HoldingRow[] = [];
  for (const account of ACCOUNTS) {
    for (const asset of INVEST_ASSET_IDS) {
      const position = player.portfolio.positions[account][asset];
      if (position.value === 0 && position.cost === 0) continue;
      rows.push({
        account,
        accountLabel: ACCOUNT_LABEL[account],
        asset,
        assetName: ASSETS[asset].name,
        value: position.value,
        cost: position.cost,
        gain: position.value - position.cost,
      });
    }
  }
  return rows;
}

export function nisaOpened(player: PlayerState): boolean {
  return player.plan.useNisa;
}

/** どの商品にも同じようにかかる、買えない理由。買えるときは null。 */
export function commonBuyBlockReason(
  player: PlayerState,
  account: Account,
  rules: Rules,
): string | null {
  if (account !== "taxable") {
    if (!nisaOpened(player))
      return "NISAの口座を開いていません。計画で「NISAを使う」を選んでください";
    if (player.age < rules.nisa.minAge) return `${rules.nisa.minAge}歳からNISAを使えます`;
  }
  if (player.cash <= 0) return "買える現金がありません";
  return null;
}

/** その商品だけにかかる、買えない理由。買えるときは null。 */
export function buyProductBlockReason(
  player: PlayerState,
  account: Account,
  asset: InvestAssetId,
  rules: Rules,
): string | null {
  if (account !== "taxable") {
    if (!canHold(account, asset)) {
      return account === "tsumitate"
        ? "この商品はつみたて投資枠では買えません"
        : "この商品は成長投資枠では買えません";
    }
    const room = nisaRoom(player.portfolio, rules);
    const left = account === "tsumitate" ? room.tsumitate : room.growth;
    if (left <= 0) return "今年のNISAの枠が残っていません";
  }
  return null;
}

/** その口座でその商品を買えない理由。買えるときは null。 */
export function buyBlockReason(
  player: PlayerState,
  account: Account,
  asset: InvestAssetId,
  rules: Rules,
): string | null {
  return (
    commonBuyBlockReason(player, account, rules) ??
    buyProductBlockReason(player, account, asset, rules)
  );
}

/** 売れない理由。売れるときは null。 */
export function sellBlockReason(
  player: PlayerState,
  account: Account,
  asset: InvestAssetId,
): string | null {
  if (player.portfolio.positions[account][asset].value <= 0) {
    return "この口座に、この商品の持ち分がありません";
  }
  return null;
}

export function tradeBlockReason(player: PlayerState, trade: Trade, rules: Rules): string | null {
  if (trade.side === "buy") return buyBlockReason(player, trade.account, trade.asset, rules);
  return sellBlockReason(player, trade.account, trade.asset);
}

export interface TradeOutcome {
  side: "buy" | "sell";
  cashDelta: Yen;
  tax: Yen;
  boughtOrSold: Yen;
}

/** 売買の前後の状態から、実際に動いた額と税金を出す。 */
export function tradeOutcome(
  before: PlayerState,
  after: PlayerState,
  side: "buy" | "sell",
): TradeOutcome {
  const cashDelta = after.cash - before.cash;
  const tax = after.stats.taxPaid - before.stats.taxPaid;
  if (side === "buy") {
    return { side, cashDelta, tax, boughtOrSold: Math.max(0, -cashDelta) };
  }
  return { side, cashDelta, tax, boughtOrSold: Math.max(0, cashDelta + tax) };
}
