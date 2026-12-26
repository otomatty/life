import {
  checkJobChange,
  computeGross,
  JOB_LIST,
  type Job,
  type JobCategory,
  type JobChangeCheck,
  jobById,
  type PlayerState,
  setJob,
  type Yen,
} from "@life/engine";

export interface JobChangeOption {
  job: Job;
  check: JobChangeCheck;
  /** 転職したあとの額面年収の目安 */
  nextGross: Yen;
  currentGross: Yen;
  diff: Yen;
}

export interface JobChangeList {
  /** どの職業にも同じ理由で転職できないとき。一覧は出さない。 */
  commonReason: string | null;
  options: JobChangeOption[];
}

/** 状態を複製して setJob し、computeGross と同じ計算で転職後の年収を求める。 */
export function estimateGrossAfterChange(player: PlayerState, jobId: string, level: number): Yen {
  const clone = structuredClone(player);
  setJob(clone, jobId, level);
  return computeGross(clone);
}

function optionOf(player: PlayerState, job: Job, priceIndex: number): JobChangeOption {
  const check = checkJobChange(player, job.id, priceIndex);
  const nextGross = estimateGrossAfterChange(player, job.id, check.level);
  const currentGross = player.career.gross;
  return { job, check, nextGross, currentGross, diff: nextGross - currentGross };
}

/**
 * 転職の候補。できる職業を先に、できない職業は理由つきで後ろに出す。
 * 今の職業は出さない。
 */
export function jobChangeList(
  player: PlayerState,
  priceIndex: number,
  category: JobCategory | "all" = "all",
): JobChangeList {
  const all: JobChangeOption[] = [];
  for (const job of JOB_LIST) {
    if (job.id === player.career.jobId) continue;
    all.push(optionOf(player, job, priceIndex));
  }
  const availableAll = all.filter((item) => item.check.ok);
  const blockedAll = all.filter((item) => !item.check.ok);
  const reasons = new Set(blockedAll.map((item) => item.check.reason ?? ""));
  const commonReason =
    all.length > 0 && availableAll.length === 0 && reasons.size === 1
      ? (blockedAll[0]?.check.reason ?? null)
      : null;
  const filtered = category === "all" ? all : all.filter((item) => item.job.category === category);
  const available = filtered.filter((item) => item.check.ok);
  const blocked = filtered.filter((item) => !item.check.ok);
  return { commonReason, options: [...available, ...blocked] };
}

/** 雇われる働き方と自営業のあいだで変わるか */
export function crossesEmploymentKind(fromSelfEmployed: boolean, toSelfEmployed: boolean): boolean {
  return fromSelfEmployed !== toSelfEmployed;
}

/**
 * その職業をいつまで続けられるかの説明。
 * 引退のある職業は、引退年齢の年の決算で次の職業に移る（year.ts と同じ）。
 */
export function retirementText(job: Job): string {
  if (job.exit) return `${job.exit.age}歳で引退し、${jobById(job.exit.to).name}に変わる`;
  if (job.kind === "selfEmployed") return "定年はない。ゲームの終わりまで働ける";
  return "65歳で定年になる";
}
