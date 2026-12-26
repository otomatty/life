import { COSTS } from "./costs";
import { clamp, type Yen, yen } from "./money";
import type { PlayerState } from "./player";
import type { Rules } from "./rules";
import { basicPension, earningsRelatedPension } from "./tax";

const MONTHS_PER_YEAR = 12;

export function isPensionStartAge(age: unknown, rules: Rules): age is number {
  return (
    typeof age === "number" &&
    Number.isInteger(age) &&
    age >= rules.pension.earliestStartAge &&
    age <= rules.pension.latestStartAge
  );
}

/** 基礎年金と厚生年金に共通の、65歳から受け取る場合に対する割合。 */
export function pensionStartRatio(age: number, rules: Rules): number {
  const { startAge, earliestStartAge, latestStartAge, earlyMonthlyReduction, lateMonthlyIncrease } =
    rules.pension;
  const months = (clamp(age, earliestStartAge, latestStartAge) - startAge) * MONTHS_PER_YEAR;
  // 月0.4%と0.7%は千分率の整数で足し引きし、最後に割合へ戻す。
  const monthly = (months < 0 ? earlyMonthlyReduction : lateMonthlyIncrease) * 1000;
  return (1000 + months * monthly) / 1000;
}

/** 物価の上昇を一部反映する、マクロ経済スライドの簡易モデル。 */
export function pensionIndexation(priceIndex: number): number {
  return 1 + (priceIndex - 1) * 0.8;
}

/**
 * これまでの記録から本人の年金の年額（手取りの目安）を出す。物価指数を省くと開始時点の物価。
 * 在職老齢年金は省き、受け取り開始後に働いた分にも開始時と同じ増減率を掛ける。
 */
export function estimatePension(
  p: PlayerState,
  rules: Rules,
  startAge: number,
  priceIndex = 1,
): Yen {
  const basic = basicPension(p.career.pensionPaidMonths, rules);
  // 平均年収×加入年数は、加入中の年収の合計に等しい。
  const employee = yen(p.career.earningsTotal * rules.pension.earningsRelatedRate);
  return yen(
    (basic + employee) *
      pensionStartRatio(startAge, rules) *
      pensionIndexation(priceIndex) *
      rules.pension.netRatio,
  );
}

/** 仕事の状態が確定した年末に、基礎年金の記録を1年分進める。 */
export function recordPensionMonths(p: PlayerState, rules: Rules): void {
  const { age, career } = p;
  const { contributionStartAge, contributionEndAge } = rules.pension;
  if (age < contributionStartAge || age >= contributionEndAge) return;
  if (career.status === "employed") {
    career.pensionPaidMonths += MONTHS_PER_YEAR;
  } else if (career.status === "student" && career.studentPension === "deferred") {
    career.pensionDeferredAges.push(age);
  } else {
    career.pensionUnpaidMonths += MONTHS_PER_YEAR;
    career.lastUnpaidAge = age;
  }
}

export function settlePension(
  p: PlayerState,
  rules: Rules,
  priceIndex: number,
  notes: string[],
): Yen {
  recordPensionMonths(p, rules);
  if (
    p.career.pensionStartedAt === null &&
    p.age >= Math.max(rules.pension.earliestStartAge, p.plan.pensionStartAge)
  ) {
    p.career.pensionStartedAt = p.age;
    const percent = (pensionStartRatio(p.age, rules) * 100).toLocaleString("ja-JP", {
      maximumFractionDigits: 1,
    });
    notes.push(`年金の受け取りを始めた（65歳から受け取る場合の${percent}%）`);
  }
  const startedAt = p.career.pensionStartedAt;
  return startedAt === null ? 0 : estimatePension(p, rules, startedAt, priceIndex);
}

/** 配偶者は基礎年金を満額受け取る。働いていた場合も昇給や退職金は扱わない。 */
export function spousePension(p: PlayerState, rules: Rules, priceIndex: number): Yen {
  if (!p.family.married || p.age < rules.pension.startAge) return 0;
  const { startAge, endAge } = COSTS.spouseWork;
  const employee = earningsRelatedPension(
    (endAge - startAge) * MONTHS_PER_YEAR,
    p.family.spouseGross,
    rules,
  );
  return yen(
    (rules.pension.basicFull + employee) * pensionIndexation(priceIndex) * rules.pension.netRatio,
  );
}

export function pensionDeferredMonths(ages: readonly number[]): number {
  return ages.length * MONTHS_PER_YEAR;
}

function canCatchUp(age: number, deferredAge: number, rules: Rules): boolean {
  return age - deferredAge < rules.pension.studentCatchUpYears;
}

export function catchUpPensionMonths(p: PlayerState, rules: Rules): number {
  return pensionDeferredMonths(
    p.career.pensionDeferredAges.filter((age) => canCatchUp(p.age, age, rules)),
  );
}

export function deferredPensionCost(p: PlayerState, rules: Rules, priceIndex: number): Yen {
  const monthly = rules.selfEmployed.nationalPensionAnnual / MONTHS_PER_YEAR;
  return yen(monthly * catchUpPensionMonths(p, rules) * priceIndex);
}

/** 追納で増える65歳からの基礎年金の年額（指定した物価、税や保険料を引く前）。 */
export function deferredPensionIncrease(p: PlayerState, rules: Rules, priceIndex = 1): Yen {
  const { pensionPaidMonths } = p.career;
  const increase =
    basicPension(pensionPaidMonths + catchUpPensionMonths(p, rules), rules) -
    basicPension(pensionPaidMonths, rules);
  return yen(increase * pensionIndexation(priceIndex));
}

/** 追納できる分を納付済みに移し、期限を過ぎた分は猶予の記録に残す。 */
export function payDeferredPension(p: PlayerState, rules: Rules): void {
  const { career } = p;
  const remaining = career.pensionDeferredAges.filter((age) => !canCatchUp(p.age, age, rules));
  career.pensionPaidMonths +=
    pensionDeferredMonths(career.pensionDeferredAges) - pensionDeferredMonths(remaining);
  career.pensionDeferredAges = remaining;
}

export function qualifiesForDisabilityPension(p: PlayerState, rules: Rules): boolean {
  const { age, career } = p;
  const { contributionStartAge, disabilityRecentYears, disabilityMinimumPaidShare } = rules.pension;
  const unpaidThisYear =
    age >= contributionStartAge &&
    career.status === "student" &&
    age < career.graduateAge &&
    career.studentPension === "unpaid";
  const covered = career.pensionPaidMonths + pensionDeferredMonths(career.pensionDeferredAges);
  const total = covered + career.pensionUnpaidMonths + (unpaidThisYear ? MONTHS_PER_YEAR : 0);
  if (age === contributionStartAge && total === 0 && career.studentPension === "unpaid")
    return false;
  const recentUnpaid =
    unpaidThisYear ||
    (career.lastUnpaidAge !== null && career.lastUnpaidAge >= age - disabilityRecentYears);
  return !recentUnpaid || (total > 0 && covered / total >= disabilityMinimumPaidShare);
}
