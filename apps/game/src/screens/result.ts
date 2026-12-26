import { findEvent } from "@life/engine";
import { h } from "../dom";
import { HUMAN_ID, type Session } from "../session";
import { cashChangeText, outcomesText } from "../text";

function recordsOf(session: Session) {
  return session.game.resolved.filter(
    (record) => record.playerId === HUMAN_ID && record.yearIndex === session.game.yearIndex,
  );
}

export function resultAnnouncement(session: Session, cashDelta: number | null): string {
  const records = recordsOf(session);
  const parts: string[] = [];
  if (records.length === 0) {
    parts.push("今年は何事もなかった。");
  } else {
    for (const record of records) {
      const event = findEvent(record.eventId);
      const choice = event?.choices.find((item) => item.id === record.choiceId);
      parts.push(choice?.label ?? "選んだ内容は記録されています。");
      const outcomes = outcomesText(choice?.effects, record.outcomes);
      if (outcomes) parts.push(outcomes);
      if (record.notes.length > 0) parts.push(record.notes.join(""));
      parts.push(record.lesson);
    }
  }
  if (cashDelta !== null) parts.push(cashChangeText(cashDelta));
  return parts.join("");
}

export function renderResult(
  panel: HTMLElement,
  session: Session,
  cashDelta: number | null,
  onSettle: () => void,
): void {
  const records = recordsOf(session);
  if (records.length === 0) {
    panel.append(h("p", {}, "今年は何事もなかった。"));
  }
  for (const record of records) {
    const event = findEvent(record.eventId);
    const choice = event?.choices.find((item) => item.id === record.choiceId);
    const outcomes = outcomesText(choice?.effects, record.outcomes);
    const notes = h("ul");
    for (const note of record.notes) notes.append(h("li", {}, note));
    panel.append(
      h("h2", {}, "選んだ内容"),
      h("p", {}, choice?.label ?? "選んだ内容は記録されています。"),
    );
    if (outcomes) panel.append(h("p", {}, outcomes));
    if (record.notes.length > 0) panel.append(notes);
    panel.append(h("h2", {}, "解説"), h("p", {}, record.lesson));
  }
  if (cashDelta !== null) panel.append(h("p", {}, cashChangeText(cashDelta)));
  panel.append(
    h(
      "div",
      { class: "action-bar" },
      h("button", { class: "primary", onClick: onSettle }, "年末の決算へ"),
    ),
  );
}
