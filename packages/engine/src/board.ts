import type { SquareKind } from "./events/types";
import type { Stage } from "./player";

/** 1周のマス数。端まで行くと0番に戻って回り続ける。 */
export const LAP_LENGTH = 24;

/**
 * 分かれ道の区間。この番号のマスは、選んだ道で種類が変わる。
 * どちらも8マスなので、コマの位置は番号だけで表せる。
 */
export const FORK_START = 8;
export const FORK_END = 16;

export const LANES = ["steady", "challenge"] as const;
export type Lane = (typeof LANES)[number];

export const LANE_LABEL: Record<Lane, string> = {
  steady: "安定の道",
  challenge: "挑戦の道",
};

export function isLane(value: unknown): value is Lane {
  return value === "steady" || value === "challenge";
}

export interface BoardArea {
  stage: Stage;
  /** 24マス。8〜15番は安定の道。 */
  main: readonly SquareKind[];
  /** 分かれ道の区間で、挑戦の道のときに使う8マス。 */
  challenge: readonly SquareKind[];
}

export interface BoardPosition {
  stage: Stage;
  index: number;
  lane: Lane;
}

/**
 * 年代ごとの盤面。1つのエリアは24マスの輪で、0番がスタート。
 *
 * 安定の道（1周）のマス数は、自動プレイで使っていた出現率に近づけてある。
 * 臨時収入15%・出費15%・ライフ20%・しごと12%・マーケット15%・もしも12%・もうけ話11%。
 * 24マスにすると、およそ 3.6・3.6・4.8・2.9・3.6・2.9・2.6 個。
 * そこから年代の特徴で、1〜2マスだけずらしている。
 * - 18〜22歳、20代、30代: ライフとしごとが多い（進路、転職、家族）
 * - 40〜50代: 出費が多い（教育費）。資産の見直しでマーケットも少し多い
 * - 60代: もしも・もうけ話が多い。しごとは少ない
 *
 * 分かれ道の8マスだけ、道で入れ替える。安定の道はライフが2マス、出費・もしもが1マスずつ多い。
 * 挑戦の道はしごと・マーケット・もうけ話・臨時収入が1マスずつ多い。
 * 同じ種類が隣り合わないように、間を空けて置いてある。
 */
export const BOARD: Record<Stage, BoardArea> = {
  // ライフ6 しごと4 臨時収入4 マーケット3 もしも3 出費2 もうけ話2
  start: {
    stage: "start",
    main: [
      "risk",
      "trap",
      "bonus",
      "market",
      "career",
      "risk",
      "bonus",
      "market",
      "life",
      "expense",
      "career",
      "market",
      "risk",
      "trap",
      "life",
      "bonus",
      "expense",
      "life",
      "career",
      "life",
      "bonus",
      "life",
      "career",
      "life",
    ],
    challenge: ["career", "market", "trap", "bonus", "career", "market", "trap", "bonus"],
  },
  // ライフ6 しごと4 マーケット4 臨時収入3 出費3 もしも2 もうけ話2
  twenties: {
    stage: "twenties",
    main: [
      "market",
      "risk",
      "trap",
      "bonus",
      "expense",
      "market",
      "career",
      "bonus",
      "life",
      "career",
      "expense",
      "market",
      "life",
      "risk",
      "trap",
      "bonus",
      "career",
      "life",
      "expense",
      "life",
      "career",
      "life",
      "market",
      "life",
    ],
    challenge: ["career", "market", "trap", "bonus", "career", "trap", "market", "bonus"],
  },
  // ライフ6 しごと4 臨時収入4 出費3 マーケット3 もしも2 もうけ話2
  thirties: {
    stage: "thirties",
    main: [
      "career",
      "trap",
      "risk",
      "bonus",
      "expense",
      "career",
      "bonus",
      "expense",
      "life",
      "market",
      "expense",
      "career",
      "life",
      "trap",
      "risk",
      "bonus",
      "market",
      "life",
      "career",
      "life",
      "bonus",
      "life",
      "market",
      "life",
    ],
    challenge: ["career", "trap", "market", "bonus", "career", "market", "trap", "bonus"],
  },
  // 出費5 マーケット4 ライフ4 臨時収入4 しごと3 もしも2 もうけ話2
  middle: {
    stage: "middle",
    main: [
      "expense",
      "career",
      "bonus",
      "market",
      "trap",
      "expense",
      "career",
      "bonus",
      "life",
      "risk",
      "trap",
      "market",
      "life",
      "expense",
      "career",
      "bonus",
      "risk",
      "market",
      "life",
      "expense",
      "bonus",
      "market",
      "expense",
      "life",
    ],
    challenge: ["career", "market", "bonus", "trap", "career", "market", "trap", "bonus"],
  },
  // もしも5 もうけ話5 ライフ4 臨時収入3 出費3 マーケット3 しごと1
  senior: {
    stage: "senior",
    main: [
      "expense",
      "risk",
      "bonus",
      "market",
      "trap",
      "expense",
      "risk",
      "bonus",
      "life",
      "trap",
      "market",
      "career",
      "life",
      "expense",
      "risk",
      "bonus",
      "trap",
      "market",
      "life",
      "risk",
      "trap",
      "life",
      "risk",
      "trap",
    ],
    challenge: ["career", "trap", "bonus", "market", "career", "trap", "market", "bonus"],
  },
};

function mod(value: number, length: number): number {
  return ((value % length) + length) % length;
}

function squareOn(squares: readonly SquareKind[], index: number): SquareKind {
  const kind = squares[index];
  if (kind === undefined) throw new RangeError("マスの番号が範囲外です");
  return kind;
}

/** いまのマスから、分かれ道の入口（8番）まで前に進むマス数。入口にいるときは次の入口までの1周。 */
function stepsUntilFork(index: number): number {
  const distance = (FORK_START - index + LAP_LENGTH) % LAP_LENGTH;
  return distance === 0 ? LAP_LENGTH : distance;
}

/** 止まったマスの種類。挑戦の道でも、分かれ道の外は安定の道と同じマス。 */
export function squareAt(position: BoardPosition): SquareKind {
  const area = BOARD[position.stage];
  const index = mod(position.index, LAP_LENGTH);
  if (position.lane === "challenge" && index >= FORK_START && index < FORK_END) {
    return squareOn(area.challenge, index - FORK_START);
  }
  return squareOn(area.main, index);
}

/**
 * マスを進んだあとの位置。元の位置は変えない。
 * 道が切り替わるのは、この移動で分かれ道の外から中へ入るときだけ。
 * 区間の中にいる間は、渡した道を無視する。出たあとも、次に入るまで道の値はそのまま残る。
 */
export function advance(position: BoardPosition, steps: number, lane: Lane): BoardPosition {
  const start = mod(position.index, LAP_LENGTH);
  const move = Math.max(steps, 0);
  const entered = move >= stepsUntilFork(start);
  return {
    stage: position.stage,
    index: mod(start + move, LAP_LENGTH),
    lane: entered ? lane : position.lane,
  };
}

/** 次のサイコロ（1〜6）で、分かれ道に外から入る可能性があるか。画面で道を選ばせるかに使う。 */
export function canChooseLane(position: BoardPosition): boolean {
  return stepsUntilFork(mod(position.index, LAP_LENGTH)) <= 6;
}
