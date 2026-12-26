import {
  applyAction,
  createGame,
  deriveSeed,
  type Education,
  findJob,
  type GameAction,
  type GameState,
  JOB_LIST,
  meetsEducation,
  type PlayerState,
  playStrategyTurn,
  Rng,
  STRATEGIES,
  type Trade,
} from "@life/engine";

/** 人間のプレイヤーID。並びの先頭。 */
export const HUMAN_ID = "you";

/** CPUの職業を、開始時の種から決めるときの値。 */
export const AUTO_JOB = "auto";

export interface CpuSetup {
  strategy: string;
  jobId: string;
}

export interface Setup {
  name: string;
  jobId: string;
  education?: Education;
  cpus: CpuSetup[];
  seed: number;
}

export interface Session {
  saveVersion: 1;
  setup: Setup;
  game: GameState;
}

export type Phase = "plan" | "event" | "result" | "finished";

const EDUCATIONS: readonly Education[] = ["highSchool", "vocational", "university"];

function isEducation(value: unknown): value is Education {
  return typeof value === "string" && (EDUCATIONS as readonly string[]).includes(value);
}

/** 空なら「あなた」。前後の空白を除き、12文字まで。 */
export function normalizeName(name: string): string {
  const trimmed = Array.from(name.trim()).slice(0, 12).join("");
  return trimmed.length > 0 ? trimmed : "あなた";
}

function resolveJobId(seed: number, index: number, jobId: string): string {
  if (jobId === AUTO_JOB) {
    return new Rng(deriveSeed(seed, `cpu-job:${index}`)).pick(JOB_LIST).id;
  }
  if (!findJob(jobId)) throw new Error(`職業が見つかりません: ${jobId}`);
  return jobId;
}

export function startSession(setup: Setup): Session {
  if (!Number.isFinite(setup.seed)) throw new Error("種が正しくありません");
  if (setup.cpus.length > 3) throw new Error("CPUは3人までです");
  const job = findJob(setup.jobId);
  if (!job) throw new Error(`職業が見つかりません: ${setup.jobId}`);
  const name = normalizeName(setup.name);
  const wanted = setup.education && isEducation(setup.education) ? setup.education : job.education;
  const education = meetsEducation(job, wanted) ? wanted : job.education;
  const cpus = setup.cpus.map((cpu, index) => {
    if (!STRATEGIES[cpu.strategy]) throw new Error(`方針がありません: ${cpu.strategy}`);
    return { strategy: cpu.strategy, jobId: resolveJobId(setup.seed, index, cpu.jobId) };
  });
  const stored: Setup = { name, jobId: job.id, education, cpus, seed: setup.seed };
  const game = createGame({ seed: setup.seed }, [
    { id: HUMAN_ID, name, jobId: job.id, education },
    ...cpus.map((cpu, index) => ({
      id: `cpu${index + 1}`,
      name: `CPU${index + 1} ${STRATEGIES[cpu.strategy]?.label ?? "CPU"}`,
      jobId: cpu.jobId,
    })),
  ]);
  return { saveVersion: 1, setup: stored, game };
}

/** 人間の操作を1つ進める。 */
export function act(session: Session, action: GameAction): Session {
  return { ...session, game: applyAction(session.game, action) };
}

/**
 * 最新のセッションを持ち、操作のたびにそこから進める。
 * 画面を開いた時点の状態を使い回すと、続けて行った売買が消える。
 */
export function followSession(initial: Session): {
  get: () => Session;
  apply: (action: GameAction) => Session;
} {
  let latest = initial;
  return {
    get: () => latest,
    apply: (action) => {
      latest = act(latest, action);
      return latest;
    },
  };
}

/** 人間の売買を、渡した最新のセッションから進める。 */
export function applyHumanTrade(session: Session, trade: Trade): Session {
  return act(session, { type: "trade", playerId: HUMAN_ID, trades: [trade] });
}

/** CPU全員の手番を進めてから、年末の決算をする。 */
export function finishYear(session: Session): Session {
  if (session.game.finished) return session;
  let game = session.game;
  for (let index = 0; index < session.setup.cpus.length; index++) {
    const cpu = session.setup.cpus[index];
    if (!cpu) continue;
    game = playStrategyTurn(game, `cpu${index + 1}`, cpu.strategy);
  }
  game = applyAction(game, { type: "endYear" });
  return { ...session, game };
}

/**
 * 段階は盤面の状態だけから決める。
 * 決算を見ている間は、すでに次の年の計画（または終了）になっている。
 */
export function phaseOf(session: Session): Phase {
  const game = session.game;
  if (game.finished) return "finished";
  if (game.pending[HUMAN_ID]) return "event";
  if (game.lastRoll[HUMAN_ID] !== undefined) return "result";
  return "plan";
}

export function humanPlayer(session: Session): PlayerState {
  const player = session.game.players.find((p) => p.id === HUMAN_ID);
  if (!player) throw new Error("プレイヤーが見つかりません");
  return player;
}
