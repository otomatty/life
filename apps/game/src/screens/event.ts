import {
  availableChoices,
  effectiveProbability,
  findEvent,
  lastYearNews,
  oddsFactors,
  SQUARE_LABEL,
  TOPIC_LABEL,
} from "@life/engine";
import { h } from "../dom";
import { HUMAN_ID, humanPlayer, type Session } from "../session";
import { chanceLabel, formatFactor, priceIndexNow, shownOdds } from "../text";

export function renderEvent(
  panel: HTMLElement,
  session: Session,
  onChoose: (choiceId: string) => void,
): void {
  const pending = session.game.pending[HUMAN_ID];
  if (!pending) {
    panel.append(h("p", {}, "選ぶ出来事がありません。"));
    return;
  }
  const event = findEvent(pending.eventId);
  if (!event) {
    panel.append(h("p", {}, "この出来事は表示できません。"));
    return;
  }
  const you = humanPlayer(session);
  const priceIndex = priceIndexNow(session.game);
  const news = lastYearNews(session.game);
  panel.append(
    h(
      "div",
      { class: "scene", dataset: { kind: event.square } },
      h("p", { class: "scene-kicker" }, SQUARE_LABEL[event.square]),
      h("p", { class: "scene-title" }, event.title),
    ),
    h("p", {}, `学びのテーマ: ${TOPIC_LABEL[event.topic]}`),
    h("p", {}, event.text),
  );
  const choices = availableChoices(session.game, HUMAN_ID);
  for (const choice of choices) {
    const parts: string[] = [choice.label];
    const body: Array<HTMLElement | string> = [h("span", { class: "choice-label" }, choice.label)];
    for (const item of shownOdds(choice.effects)) {
      const probability = item.odds
        ? effectiveProbability(you, news, priceIndex, item.base, item.odds)
        : effectiveProbability(you, news, priceIndex, item.base);
      const oddsText = `成功の見込み ${chanceLabel(probability)}`;
      parts.push(oddsText);
      body.push(h("span", { class: "odds" }, oddsText));
      const factors = item.odds
        ? oddsFactors(you, news, priceIndex, item.odds)
        : oddsFactors(you, news, priceIndex);
      if (factors.length > 0) {
        body.push(h("span", { class: "factor-lead" }, "何で変わるか"));
        const list = h("span", { class: "factors" });
        for (const factor of factors) {
          const line = formatFactor(factor);
          parts.push(line);
          list.append(h("span", { class: "factor" }, line));
        }
        body.push(list);
      }
    }
    panel.append(
      h(
        "button",
        {
          class: "choice-card",
          ariaLabel: parts.join("。"),
          onClick: () => onChoose(choice.id),
        },
        ...body,
      ),
    );
  }
}
