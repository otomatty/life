import {
  ACCOUNT_LABEL,
  ACCOUNTS,
  type Account,
  ASSETS,
  formatYen,
  GameError,
  INVEST_ASSET_IDS,
  type InvestAssetId,
  MAN,
  nisaRoom,
  rulesOf,
  type Trade,
  yen,
} from "@life/engine";
import { h } from "../dom";
import { humanPlayer, type Session } from "../session";
import {
  buyBlockReason,
  buyProductBlockReason,
  commonBuyBlockReason,
  holdingRows,
  nisaOpened,
  sellBlockReason,
  tradeOutcome,
} from "../trade";
import { renderHud } from "./hud";

const STEP_MAN = 0.5;
const MAX_MAN = 10000;

function isAccount(value: string): value is Account {
  return (ACCOUNTS as readonly string[]).includes(value);
}

function isAsset(value: string): value is InvestAssetId {
  return (INVEST_ASSET_IDS as readonly string[]).includes(value);
}

function readMan(input: HTMLInputElement): number {
  const value = Number(input.value);
  if (!Number.isFinite(value) || value <= 0) return 0;
  const steps = Math.min(MAX_MAN, Math.round(value * 2) / 2);
  return yen(steps * MAN);
}

export function renderTrade(
  root: HTMLElement,
  session: Session,
  onBack: () => void,
  onTrade: (trade: Trade) => Session,
): void {
  let current = session;
  const rules = rulesOf(current.game);
  let side: "buy" | "sell" = "buy";
  let account: Account = "taxable";
  let asset: InvestAssetId = "worldIndex";
  let amountYen = 0;
  let message = "";
  let errorText = "";

  const draw = (focusName?: string): void => {
    const scrollY = window.scrollY;
    const you = humanPlayer(current);
    const room = nisaRoom(you.portfolio, rules);
    root.replaceChildren();
    root.append(h("h1", {}, "売買"), renderHud(current));
    root.append(
      h(
        "p",
        { class: "disclaimer" },
        "商品は架空の市場のものです。将来の値動きを約束するものではありません。",
      ),
      h("h2", {}, "持っている商品"),
    );

    const rows = holdingRows(you);
    if (you.portfolio.deposit > 0) {
      root.append(h("p", {}, `定期預金 ${formatYen(you.portfolio.deposit)}`));
    }
    if (rows.length === 0) {
      root.append(h("p", {}, "投資の持ち分はまだありません。"));
    } else {
      const table = h("table", { class: "money-table" });
      table.append(
        h(
          "thead",
          {},
          h(
            "tr",
            {},
            h("th", {}, "口座"),
            h("th", {}, "商品"),
            h("th", {}, "評価額"),
            h("th", {}, "損益"),
          ),
        ),
      );
      const body = h("tbody");
      for (const row of rows) {
        const gain =
          row.gain > 0
            ? `+${formatYen(row.gain)}`
            : row.gain < 0
              ? `−${formatYen(Math.abs(row.gain))}`
              : formatYen(0);
        body.append(
          h(
            "tr",
            {},
            h("td", {}, row.accountLabel),
            h("td", {}, row.assetName),
            h("td", { class: "num" }, formatYen(row.value)),
            h("td", { class: "num" }, gain),
          ),
        );
      }
      table.append(body);
      root.append(h("div", { class: "table-wrap" }, table));
    }

    root.append(
      h("h2", {}, "NISAの残り枠"),
      nisaOpened(you)
        ? h(
            "ul",
            {},
            h("li", {}, `つみたて投資枠 あと${formatYen(room.tsumitate)}`),
            h("li", {}, `成長投資枠 あと${formatYen(room.growth)}`),
            h("li", {}, `生涯の枠 あと${formatYen(room.lifetime)}`),
          )
        : h("p", {}, "NISAの口座を開いていません。計画で「NISAを使う」を選ぶと使えます。"),
    );

    if (message) {
      root.append(h("p", { class: "note trade-result", ariaLive: "polite" }, message));
    }
    if (errorText) root.append(h("p", { class: "warn" }, errorText));

    const form = h("form");
    const sideBox = h("fieldset", {}, h("legend", {}, "買うか売るか"));
    for (const item of ["buy", "sell"] as const) {
      sideBox.append(
        h(
          "label",
          { class: "choice" },
          h("input", {
            type: "radio",
            name: "side",
            value: item,
            checked: side === item,
            onChange: () => {
              side = item;
              message = "";
              errorText = "";
              draw(`side-${item}`);
            },
          }),
          item === "buy" ? "買う" : "売る",
        ),
      );
    }

    const accountSelect = h("select", { name: "account", ariaLabel: "口座" });
    for (const item of ACCOUNTS) {
      accountSelect.append(
        h("option", { value: item, selected: account === item }, ACCOUNT_LABEL[item]),
      );
    }
    accountSelect.addEventListener("change", () => {
      if (isAccount(accountSelect.value)) account = accountSelect.value;
      draw("account");
    });

    const commonBuy = side === "buy" ? commonBuyBlockReason(you, account, rules) : null;
    const assetSelect = h("select", { name: "asset", ariaLabel: "商品" });
    for (const item of INVEST_ASSET_IDS) {
      const reason =
        side === "buy"
          ? buyProductBlockReason(you, account, item, rules)
          : sellBlockReason(you, account, item);
      const option = h(
        "option",
        { value: item, selected: asset === item, disabled: reason !== null },
        reason ? `${ASSETS[item].name}（${reason}）` : ASSETS[item].name,
      );
      assetSelect.append(option);
    }
    assetSelect.addEventListener("change", () => {
      if (isAsset(assetSelect.value)) asset = assetSelect.value;
      draw("asset");
    });

    const block =
      side === "buy"
        ? buyBlockReason(you, account, asset, rules)
        : sellBlockReason(you, account, asset);
    const amountInput = h("input", {
      type: "number",
      name: "amount",
      min: "0",
      max: String(MAX_MAN),
      step: String(STEP_MAN),
      inputMode: "decimal",
      value: String(amountYen / MAN),
      ariaLabel: "金額（万円）",
    });
    amountInput.addEventListener("input", () => {
      amountYen = readMan(amountInput);
    });

    form.append(
      h("h2", {}, "注文"),
      sideBox,
      h("label", { class: "field" }, h("span", {}, "口座"), accountSelect),
    );
    if (commonBuy) form.append(h("p", { class: "warn" }, commonBuy));
    form.append(h("label", { class: "field" }, h("span", {}, "商品"), assetSelect));
    if (block && block !== commonBuy) form.append(h("p", { class: "warn" }, block));
    else if (!block) {
      form.append(
        h("p", { class: "note" }, ASSETS[asset].description),
        h("label", { class: "field" }, h("span", {}, "金額（万円、0.5万円刻み）"), amountInput),
      );
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      amountYen = readMan(amountInput);
      const reason =
        side === "buy"
          ? buyBlockReason(you, account, asset, rules)
          : sellBlockReason(you, account, asset);
      if (reason) {
        errorText = reason;
        draw("amount");
        return;
      }
      if (amountYen <= 0) {
        errorText = "金額を入れてください";
        draw("amount");
        return;
      }
      const before = humanPlayer(current);
      try {
        current = onTrade({ side, account, asset, amount: amountYen });
      } catch (error) {
        errorText = error instanceof GameError ? error.message : "売買できませんでした";
        draw("amount");
        return;
      }
      const after = humanPlayer(current);
      const outcome = tradeOutcome(before, after, side);
      if (side === "buy") {
        message =
          outcome.boughtOrSold > 0
            ? `実際に買えた額は${formatYen(outcome.boughtOrSold)}です。`
            : "買えませんでした。枠や手元のお金を確かめてください。";
      } else if (outcome.boughtOrSold > 0) {
        message = `実際に売れた額は${formatYen(outcome.boughtOrSold)}です。引かれた税金は${formatYen(outcome.tax)}です。手元に入った額は${formatYen(outcome.cashDelta)}です。`;
      } else {
        message = "売れませんでした。";
      }
      errorText = "";
      amountYen = 0;
      draw("amount");
    });

    form.append(
      h(
        "div",
        { class: "action-bar action-row" },
        h(
          "button",
          { type: "submit", class: "primary", disabled: block !== null },
          side === "buy" ? "買う" : "売る",
        ),
        h("button", { class: "secondary", onClick: onBack }, "計画に戻る"),
      ),
    );
    root.append(form);

    if (focusName) {
      window.scrollTo(0, scrollY);
      const target =
        focusName === "account"
          ? root.querySelector('select[name="account"]')
          : focusName === "asset"
            ? root.querySelector('select[name="asset"]')
            : focusName === "amount"
              ? // 買って現金を使い切る・全部売るなどで入力欄が消えたときは、口座の選択へ。
                (root.querySelector('input[name="amount"]') ??
                root.querySelector('select[name="account"]'))
              : root.querySelector(`input[name="side"][value="${focusName.slice(5)}"]`);
      if (target instanceof HTMLElement) target.focus({ preventScroll: true });
    }
  };

  draw();
}
