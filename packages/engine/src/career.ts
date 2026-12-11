import { COSTS, STUDY_PLAN } from "./costs";
import {
  breakthroughChance,
  EDUCATION_RANK,
  educationFactor,
  expToNext,
  type Job,
  jobById,
  levelOf,
  MAX_JOB_LEVEL,
} from "./jobs";
import { type Yen, yen } from "./money";
import type { PlayerState } from "./player";
import type { Rng } from "./rng";

export function jobOf(p: PlayerState): Job {
  return jobById(p.career.jobId);
}

export function jobTitle(p: PlayerState): string {
  return levelOf(jobOf(p), p.career.level).title;
}

/** 会社員・公務員として雇われて働いているか（自営業・学生・退職後は false） */
export function isSalaried(p: PlayerState): boolean {
  return p.career.status === "employed" && jobOf(p).kind !== "selfEmployed";
}

export function isSelfEmployed(p: PlayerState): boolean {
  return p.career.status === "employed" && jobOf(p).kind === "selfEmployed";
}

/** 額面年収 = 職業とレベルの年収 × 賃金の水準 × 学歴 × その人の上乗せ（転職・昇進など） */
export function computeGross(p: PlayerState): Yen {
  const job = jobOf(p);
  const base = levelOf(job, p.career.level).gross;
  return yen(
    base * p.career.wageIndex * educationFactor(job, p.career.education) * p.career.personal,
  );
}

export function recomputeGross(p: PlayerState): void {
  p.career.gross = computeGross(p);
}

/** その人だけの年収の上乗せを変える（転職の成功、昇進、再雇用での減額など） */
export function scaleSalary(p: PlayerState, ratio: number): void {
  p.career.personal = Math.min(2.5, Math.max(0.4, p.career.personal * ratio));
  recomputeGross(p);
}

/** 1年働いて得る経験値（学びへの投資を含む） */
export function yearlyExp(p: PlayerState): number {
  return (10 + STUDY_PLAN[p.plan.study].exp) * jobOf(p).expRate;
}

/**
 * 経験値を加え、たまっていればレベルアップに挑戦する。
 * 壁のある職業（breakthrough < 1）は失敗することがあり、そのときは経験値が半分に戻る。
 */
export function gainExp(p: PlayerState, amount: number, rng: Rng, notes: string[]): number {
  if (p.career.status !== "employed") return 0;
  const job = jobOf(p);
  p.career.exp += Math.max(0, amount);
  let gained = 0;
  // 1年に上がるのは2レベルまで
  while (
    gained < 2 &&
    p.career.level < MAX_JOB_LEVEL &&
    p.career.exp >= expToNext(p.career.level)
  ) {
    const need = expToNext(p.career.level);
    const chance = breakthroughChance(job, p.career.level);
    if (chance >= 1 || rng.chance(chance)) {
      p.career.exp -= need;
      p.career.level += 1;
      gained += 1;
      notes.push(`レベルアップ！「${levelOf(job, p.career.level).title}」になった`);
    } else {
      p.career.exp = 0;
      notes.push("次の段階への壁を越えられなかった。もう一度力をつけて挑戦する");
      break;
    }
  }
  if (p.career.level >= MAX_JOB_LEVEL) p.career.exp = 0;
  if (gained > 0) recomputeGross(p);
  return gained;
}

/** レベルを直接上下させる（大ヒット・事業の失敗など） */
export function shiftLevel(p: PlayerState, delta: number): void {
  p.career.level = Math.min(MAX_JOB_LEVEL, Math.max(1, p.career.level + delta));
  if (delta < 0) p.career.exp = 0;
  recomputeGross(p);
}

export interface JobChangeCheck {
  ok: boolean;
  reason?: string;
  cost: Yen;
  /** 転職後のレベル */
  level: number;
}

/** 転職の間隔（年） */
export const JOB_CHANGE_INTERVAL = 3;

/**
 * 転職できるか、費用はいくらか、転職後のレベルはいくつかを調べる。
 * 同じ分野ならレベルは1つ下がるだけ。別の分野ならおよそ半分からやり直す。
 */
export function checkJobChange(p: PlayerState, jobId: string, priceIndex: number): JobChangeCheck {
  const current = jobOf(p);
  const target = jobById(jobId);
  const level =
    target.category === current.category
      ? Math.max(1, p.career.level - 1)
      : Math.max(1, Math.ceil(p.career.level / 2));
  const needsStudy = EDUCATION_RANK[p.career.education] < EDUCATION_RANK[target.education];
  // 学歴が足りない分は、働きながら学び直す費用として上乗せする
  const cost = yen((target.retrainCost + (needsStudy ? COSTS.reskillCost : 0)) * priceIndex);
  const fail = (reason: string): JobChangeCheck => ({ ok: false, reason, cost, level });
  if (p.career.status !== "employed") return fail("働いている間だけ転職できます");
  if (target.id === current.id) return fail("今と同じ職業です");
  if (!target.midCareer) return fail(`${target.name}は、最初の進路でしか選べません`);
  if (p.age >= 60) return fail("60歳からは転職できません");
  if (p.age - p.career.jobChangedAt < JOB_CHANGE_INTERVAL) {
    return fail(`転職は${JOB_CHANGE_INTERVAL}年に1回までです`);
  }
  if (p.cash < cost) return fail("学び直し・開業の費用が足りません");
  return { ok: true, cost, level };
}

/** 職業を変える（条件の確認はしない）。イベントの効果からも使う。 */
export function setJob(p: PlayerState, jobId: string, level: number): void {
  const target = jobById(jobId);
  p.career.jobId = target.id;
  p.career.level = Math.min(MAX_JOB_LEVEL, Math.max(1, Math.round(level)));
  p.career.exp = 0;
  p.career.jobChangedAt = p.age;
  p.career.retireAge = target.kind === "selfEmployed" ? COSTS.selfEmployedRetireAge : 65;
  recomputeGross(p);
}

/** 退職金の目安（勤続年数×退職前の年収×率）。自営業にはない。 */
export function severancePay(p: PlayerState): Yen {
  const job = jobOf(p);
  if (job.kind === "selfEmployed") return 0;
  const years = p.career.employeeMonths / 12;
  return yen(years * p.career.gross * COSTS.severanceRate[job.kind]);
}
