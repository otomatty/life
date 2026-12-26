import {
  advance,
  type BoardPosition,
  FORK_END,
  FORK_START,
  type Lane,
  SQUARE_KINDS,
  SQUARE_LABEL,
  STAGE_LABEL,
  type Stage,
  squareAt,
} from "@life/engine";
import { h } from "../dom";
import { initialOf, SQUARE_MARK } from "../text";

export interface BoardPiece {
  id: string;
  name: string;
  position: BoardPosition;
  colorIndex: number;
  /** コマに出す文字。指定がなければ名前の先頭。 */
  mark?: string;
}

export interface BoardAnimation {
  pieceId: string;
  from: BoardPosition;
  steps: number;
  lane: Lane;
}

export interface BoardModel {
  stage: Stage;
  pieces: readonly BoardPiece[];
  dice: number | null;
  animation: BoardAnimation | null;
  onAnimationDone: () => void;
}

interface Spot {
  index: number;
  lane: Lane;
  row: number;
  col: number;
}

const PIECE_CLASS = ["piece-you", "piece-1", "piece-2", "piece-3"];

let timer: number | undefined;

function clearTimer(): void {
  if (timer !== undefined) {
    window.clearTimeout(timer);
    timer = undefined;
  }
}

function spots(): Spot[] {
  const list: Spot[] = [];
  const top = [4, 3, 2, 1, 0, 23, 22, 21, 20, 19];
  for (let col = 0; col < top.length; col++) {
    const index = top[col];
    if (index === undefined) continue;
    list.push({ index, lane: "steady", row: 1, col: col + 1 });
  }
  list.push({ index: 5, lane: "steady", row: 2, col: 1 });
  list.push({ index: 18, lane: "steady", row: 2, col: 10 });
  list.push({ index: 6, lane: "steady", row: 3, col: 1 });
  list.push({ index: 17, lane: "steady", row: 3, col: 10 });
  list.push({ index: 7, lane: "steady", row: 4, col: 1 });
  for (let offset = 0; offset < 8; offset++) {
    list.push({ index: FORK_START + offset, lane: "steady", row: 4, col: offset + 2 });
    list.push({ index: FORK_START + offset, lane: "challenge", row: 5, col: offset + 2 });
  }
  list.push({ index: 16, lane: "steady", row: 4, col: 10 });
  return list;
}

function spotKey(position: BoardPosition): string {
  const index = ((position.index % 24) + 24) % 24;
  if (position.lane === "challenge" && index >= FORK_START && index < FORK_END) {
    return `challenge:${index}`;
  }
  return `steady:${index}`;
}

function placePiece(board: HTMLElement, piece: HTMLElement, position: BoardPosition): void {
  const cell = board.querySelector(`[data-spot="${spotKey(position)}"] .pieces`);
  if (cell) cell.append(piece);
}

export function renderBoard(parent: HTMLElement, model: BoardModel): void {
  clearTimer();
  const board = h("div", {
    class: "board",
    role: "group",
    ariaLabel: `${STAGE_LABEL[model.stage]}の盤面`,
    ariaBusy: model.animation ? "true" : "false",
  });
  for (const spot of spots()) {
    const kind = squareAt({ stage: model.stage, index: spot.index, lane: spot.lane });
    const laneName = spot.lane === "challenge" ? "挑戦の道" : "安定の道";
    const start = spot.index === 0 && spot.lane === "steady" ? " スタート" : "";
    const cell = h(
      "div",
      {
        class: "cell",
        dataset: {
          kind,
          spot: spotKey({ stage: model.stage, index: spot.index, lane: spot.lane }),
        },
        ariaLabel: `${spot.index}番 ${laneName} ${SQUARE_LABEL[kind]}${start}`,
      },
      h("span", { class: "mark" }, SQUARE_MARK[kind]),
      spot.index === 0 && spot.lane === "steady" ? h("span", { class: "start-mark" }, "始") : null,
      h("span", { class: "pieces" }),
    );
    cell.style.gridColumn = String(spot.col);
    cell.style.gridRow = String(spot.row);
    board.append(cell);
  }
  const center = h(
    "div",
    { class: "center" },
    h("p", { class: "center-stage" }, STAGE_LABEL[model.stage]),
    h(
      "p",
      { class: "center-dice" },
      model.dice === null ? "サイコロはこれからです" : `サイコロの目 ${model.dice}`,
    ),
  );
  center.style.gridColumn = "2 / 10";
  center.style.gridRow = "2 / 4";
  board.append(center);

  const pieces = new Map<string, HTMLElement>();
  for (const piece of model.pieces) {
    if (piece.position.stage !== model.stage) continue;
    const color = PIECE_CLASS[piece.colorIndex] ?? "piece-1";
    const token = h(
      "span",
      { class: `piece ${color}`, ariaLabel: `${piece.name}のコマ` },
      piece.mark ?? initialOf(piece.name),
    );
    const startAt =
      model.animation && model.animation.pieceId === piece.id
        ? model.animation.from
        : piece.position;
    placePiece(board, token, startAt);
    pieces.set(piece.id, token);
  }

  const legend = h("ul", { class: "legend" });
  for (const kind of SQUARE_KINDS) {
    legend.append(
      h(
        "li",
        {},
        h("span", { class: "swatch", dataset: { kind } }, SQUARE_MARK[kind]),
        SQUARE_LABEL[kind],
      ),
    );
  }
  legend.append(h("li", {}, h("span", { class: "swatch start-swatch" }, "始"), "スタート"));
  parent.replaceChildren(board, legend);

  const animation = model.animation;
  const moving = animation ? pieces.get(animation.pieceId) : undefined;
  if (!animation || !moving) return;
  const frames: BoardPosition[] = [];
  for (let step = 1; step <= animation.steps; step++) {
    frames.push(advance(animation.from, step, animation.lane));
  }
  let index = 0;
  let finished = false;
  const tick = (): void => {
    const frame = frames[index];
    if (!frame) {
      if (finished) return;
      finished = true;
      timer = undefined;
      model.onAnimationDone();
      return;
    }
    placePiece(board, moving, frame);
    index += 1;
    timer = window.setTimeout(tick, 150);
  };
  timer = window.setTimeout(tick, 150);
}
