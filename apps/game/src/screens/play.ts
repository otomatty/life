import { findEvent, type Lane, stageOf, type YearPlan } from "@life/engine";
import { h } from "../dom";
import { HUMAN_ID, humanPlayer, phaseOf, type Session } from "../session";
import { type BoardAnimation, type BoardModel, type BoardPiece, renderBoard } from "./board";
import { renderEvent } from "./event";
import { renderHud } from "./hud";
import { renderPlan } from "./plan";
import { renderResult } from "./result";

export interface PlayContext {
  session: Session;
  animating: boolean;
  animation: BoardAnimation | null;
  cashDelta: number | null;
  /** 計画画面で最初に選んでおく道。ないときは、コマがいる道。 */
  chosenLane: Lane | undefined;
  onRoll: (plan: Partial<YearPlan>, lane: Lane | undefined) => void;
  onChoose: (choiceId: string) => void;
  onSettle: () => void;
  onAnimationDone: () => void;
  onOpenJob: (plan: Partial<YearPlan>, lane: Lane | undefined) => void;
  onOpenTrade: (plan: Partial<YearPlan>, lane: Lane | undefined) => void;
}

function screenTitle(ctx: PlayContext): string {
  if (ctx.animating) return "コマが進んでいます";
  const phase = phaseOf(ctx.session);
  if (phase === "plan") return "今年の計画";
  if (phase === "result") return "今年の結果";
  const pending = ctx.session.game.pending[HUMAN_ID];
  if (!pending) return "止まったマス";
  return findEvent(pending.eventId)?.title ?? "止まったマス";
}

function boardModel(ctx: PlayContext): BoardModel {
  const you = humanPlayer(ctx.session);
  const stage = stageOf(you.age);
  const pieces: BoardPiece[] = [];
  for (let index = 0; index < ctx.session.game.players.length; index++) {
    const player = ctx.session.game.players[index];
    if (!player) continue;
    const position = ctx.session.game.positions[player.id];
    if (!position || position.stage !== stage) continue;
    const piece: BoardPiece = { id: player.id, name: player.name, position, colorIndex: index };
    if (player.id !== HUMAN_ID) piece.mark = String(index);
    pieces.push(piece);
  }
  const dice = ctx.session.game.lastRoll[HUMAN_ID];
  return {
    stage,
    pieces,
    dice: dice === undefined ? null : dice,
    animation: ctx.animation,
    onAnimationDone: ctx.onAnimationDone,
  };
}

export function renderPlay(root: HTMLElement, ctx: PlayContext): void {
  const panel = h("div", { class: "panel" });
  if (ctx.animating) {
    panel.append(h("p", {}, "マスを1つずつ進んでいます。終わるまで待ってください。"));
  } else {
    const phase = phaseOf(ctx.session);
    if (phase === "plan") {
      renderPlan(panel, ctx.session, ctx.chosenLane, ctx.onRoll, ctx.onOpenJob, ctx.onOpenTrade);
    } else if (phase === "event") renderEvent(panel, ctx.session, ctx.onChoose);
    else if (phase === "result") renderResult(panel, ctx.session, ctx.cashDelta, ctx.onSettle);
  }
  const mount = h("div", { class: "board-mount" });
  root.append(
    h("h1", {}, screenTitle(ctx)),
    renderHud(ctx.session),
    h("div", { class: "play-layout" }, mount, panel),
  );
  renderBoard(mount, boardModel(ctx));
}
