import { ranking } from "@life/engine";
import { h } from "../dom";
import type { Session } from "../session";

export function renderFinished(root: HTMLElement, session: Session, onTitle: () => void): void {
  const list = h("ol", { class: "ranking" });
  for (const [index, row] of ranking(session.game).entries()) {
    list.append(h("li", {}, `${index + 1}位　${row.name}　${row.score.toLocaleString("ja-JP")}点`));
  }
  root.append(
    h("h1", {}, "順位"),
    list,
    h("button", { class: "secondary", onClick: onTitle }, "タイトルへ"),
  );
}
