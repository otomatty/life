import {
  formatYen,
  jobOf,
  jobTitle,
  netWorth,
  STAGE_LABEL,
  stageOf,
  totalDebt,
  totalFinancialAssets,
} from "@life/engine";
import { h } from "../dom";
import { humanPlayer, type Session } from "../session";

function careerLabel(session: Session): string {
  const you = humanPlayer(session);
  const status =
    you.career.status === "student"
      ? "（在学中）"
      : you.career.status === "retired"
        ? "（退職）"
        : "";
  return `${jobOf(you).name}　${jobTitle(you)}${status}`;
}

export function renderHud(session: Session): HTMLElement {
  const you = humanPlayer(session);
  const section = h("section", { class: "hud", ariaLabel: "いまのようす" });
  const money = h("dl", { class: "hud-money" });
  const rows: [string, string][] = [
    ["年齢", `${you.age}歳`],
    ["年代", STAGE_LABEL[stageOf(you.age)]],
    ["現金", formatYen(you.cash)],
    ["金融資産", formatYen(totalFinancialAssets(you.portfolio))],
    ["借金", formatYen(totalDebt(you))],
    ["純資産", formatYen(netWorth(you))],
    ["職業", careerLabel(session)],
    ["幸福度", String(you.happiness)],
  ];
  for (const [term, value] of rows) {
    money.append(h("dt", {}, term), h("dd", {}, value));
  }
  section.append(money);
  if (session.game.players.length > 1) {
    const list = h("ul");
    for (const player of session.game.players) {
      list.append(h("li", {}, `${player.name}　${formatYen(netWorth(player))}`));
    }
    section.append(h("details", { class: "cpu-list" }, h("summary", {}, "全員の純資産"), list));
  }
  return section;
}
