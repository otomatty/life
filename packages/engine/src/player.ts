import { BASE_HAPPINESS } from "./costs";
import {
  DEFAULT_JOB_ID,
  type Education,
  educationFactor,
  jobById,
  levelOf,
  meetsEducation,
  studyYearsFor,
} from "./jobs";
import type { Loan } from "./loan";
import { man, type Yen } from "./money";
import { createPortfolio, type InvestAssetId, type Portfolio } from "./portfolio";
import { RULES_2026 } from "./rules";

export const STAGES = ["start", "twenties", "thirties", "middle", "senior"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  start: "18〜22歳 進学・就職",
  twenties: "20代 積立スタート",
  thirties: "30代 住宅と家族",
  middle: "40〜50代 教育費の山",
  senior: "60代〜 年金と取り崩し",
};

export function stageOf(age: number): Stage {
  if (age < 23) return "start";
  if (age < 30) return "twenties";
  if (age < 40) return "thirties";
  if (age < 60) return "middle";
  return "senior";
}

export const EDUCATION_LABEL: Record<Education, string> = {
  highSchool: "高校卒業後に就職",
  vocational: "専門学校（2年）",
  university: "大学（4年）",
};

export type LivingLevel = "frugal" | "standard" | "comfortable";
export const LIVING_LABEL: Record<LivingLevel, string> = {
  frugal: "節約（収入が増えても、暮らしはあまり大きくしない）",
  standard: "ふつう（収入に合わせて、暮らしも良くしていく）",
  comfortable: "ゆとり（収入の多くを、今の暮らしに使う）",
};

/** 学びへの投資（資格の勉強・講座など） */
export type StudyLevel = "none" | "light" | "serious";
export const STUDY_LABEL: Record<StudyLevel, string> = {
  none: "しない",
  light: "少し学ぶ（月1万円）",
  serious: "本気で学ぶ（月3万円）",
};

export interface YearPlan {
  living: LivingLevel;
  /** 学びへの投資。経験値が早くたまり、レベルアップが早くなる。 */
  study: StudyLevel;
  /** 毎月の積立額（給料日に先取りする） */
  monthlyInvest: Yen;
  /** 積立の配分（合計が1でなくてもよい。比率として使う） */
  allocation: Record<InvestAssetId, number>;
  /** NISA口座を使うか（口座を開くまでは false） */
  useNisa: boolean;
  /** 毎月の定期預金への積立 */
  monthlyDeposit: Yen;
  /** 年金の受け取りを始める年齢（60〜75歳。始めたあとは変えても効果がない） */
  pensionStartAge: number;
}

export type CareerStatus = "student" | "employed" | "retired";

export interface Career {
  status: CareerStatus;
  education: Education;
  /** 職業（jobs.ts の id） */
  jobId: string;
  /** 職業のレベル（1〜6） */
  level: number;
  /** 次のレベルに向けてたまっている経験値 */
  exp: number;
  /** その人だけの年収の上乗せ（転職の成功、昇進、再雇用での減額など） */
  personal: number;
  /** 世の中の賃金の水準（開始時点=1）。物価と景気で毎年変わる。 */
  wageIndex: number;
  /** 最後に転職した年齢 */
  jobChangedAt: number;
  /** 額面年収（職業・レベル・賃金の水準から計算した値）。学生の間は卒業後の見込み額。 */
  gross: Yen;
  graduateAge: number;
  /** 厚生年金に入っていた月数 */
  employeeMonths: number;
  /** 厚生年金加入中の額面年収の合計（保険料と同じ上限で、開始時点の物価に直した額） */
  earningsTotal: Yen;
  /** 20〜59歳の間に基礎年金の保険料を納めた月数 */
  pensionPaidMonths: number;
  /** 学生納付特例で支払いを延ばし、まだ追納していない年齢（1つで12か月） */
  pensionDeferredAges: number[];
  /** 20〜59歳の間に基礎年金の保険料が未納だった月数 */
  pensionUnpaidMonths: number;
  /** 最後に未納だった年齢（未納がなければ null） */
  lastUnpaidAge: number | null;
  /** 学生の間の保険料を、猶予と未納のどちらで記録するか */
  studentPension: "deferred" | "unpaid";
  /** 年金の受け取りを実際に始めた年齢（受け取り前は null） */
  pensionStartedAt: number | null;
  retireAge: number;
}

export interface Family {
  married: boolean;
  /** 配偶者の額面年収（開始時点の物価。0なら専業） */
  spouseGross: Yen;
  childAges: number[];
}

export type HousingKind = "parents" | "rent" | "own";
export interface Housing {
  kind: HousingKind;
  /** 家賃（年額・開始時点の物価） */
  rent: Yen;
  homeValue: Yen;
}

export interface Insurance {
  /** 医療保険 */
  medical: boolean;
  /** 死亡・就業不能などの保障 */
  life: boolean;
  /** 火災・地震（持ち家のとき） */
  fire: boolean;
  /** すすめられるままに入った割高な保険 */
  heavy: boolean;
  /** 個人賠償責任保険（自転車事故など、人にけがをさせたとき） */
  liability: boolean;
  /** 地震保険（火災保険とセットで入る） */
  earthquake: boolean;
}

/** 毎年続くお金の出入り（ペットの費用、習い事、副業の収入、家賃収入など）。金額は開始時点の物価。 */
export interface Stream {
  id: string;
  label: string;
  /** 年額。プラスは収入、マイナスは支出。 */
  amount: Yen;
  yearsLeft: number;
}

export interface PlayerStats {
  taxPaid: Yen;
  interestPaid: Yen;
  scamLoss: Yen;
  forcedSales: number;
  revolvingYears: number;
  /** 暗号資産・FX・起業などの勝負で増減したお金の合計 */
  speculationGain: Yen;
}

export const HAPPINESS_FACTORS = [
  "event",
  "living",
  "job",
  "study",
  "savings",
  "shortage",
  "revolving",
  "restructured",
  "squeezed",
  "drift",
  "limit",
] as const;
export type HappinessFactorId = (typeof HAPPINESS_FACTORS)[number];

export const HAPPINESS_FACTOR_LABEL: Record<HappinessFactorId, string> = {
  event: "出来事",
  living: "暮らしの水準",
  job: "仕事のやりがいと負担",
  study: "学びの負担",
  savings: "生活費6か月分の蓄え",
  shortage: "蓄えが1か月分より少ない",
  revolving: "リボ払い",
  restructured: "債務整理",
  squeezed: "暮らしの切り詰め",
  drift: "時間がたって、ふだんの気持ちに戻る",
  limit: "0〜100の範囲におさめる",
};

export interface HappinessFactor {
  id: HappinessFactorId;
  amount: number;
}

export interface YearReport {
  yearIndex: number;
  age: number;
  regime: string;
  income: Yen;
  expenses: Yen;
  loanPayments: Yen;
  invested: Yen;
  investmentGain: Yen;
  taxes: Yen;
  cash: Yen;
  financialAssets: Yen;
  debt: Yen;
  netWorth: Yen;
  /** 開始時点の物価に直した純資産 */
  realNetWorth: Yen;
  livingCost: Yen;
  /** その年の生活水準（住居費・教育費などを除く生活費。開始時点の物価） */
  lifestyle: Yen;
  happiness: number;
  happinessFactors: HappinessFactor[];
  /** その年の職業・レベル・額面年収（年収はその年のブレを含む） */
  jobId: string;
  jobLevel: number;
  gross: Yen;
  notes: string[];
}

export interface PlayerState {
  id: string;
  name: string;
  age: number;
  /** 普通預金（生活費の口座） */
  cash: Yen;
  portfolio: Portfolio;
  loans: Loan[];
  career: Career;
  family: Family;
  housing: Housing;
  insurance: Insurance;
  /**
   * 今の生活水準（年間の生活費。開始時点の物価）。収入に合わせて上がり、下げるのはゆっくり。
   * 0 のときは最低ラインの生活費を使う。
   */
  lifestyle: Yen;
  streams: Stream[];
  /** 0〜100 */
  happiness: number;
  /** 前の決算から、出来事で実際に動いた幸福度の合計。 */
  happinessFromEvents: number;
  plan: YearPlan;
  flags: string[];
  /** 選択の結果として読んだ解説のID */
  lessons: string[];
  stats: PlayerStats;
  history: YearReport[];
  nextLoanId: number;
}

export interface CreatePlayerOptions {
  id: string;
  name: string;
  /** 目指す職業。指定がなければ会社員（事務・企画）。 */
  jobId?: string;
  /** 学歴。指定がなければ職業に必要な学歴。足りない場合は必要な学歴まで進学する。 */
  education?: Education;
  startAge?: number;
}

export function defaultPlan(): YearPlan {
  return {
    living: "standard",
    study: "none",
    monthlyInvest: 0,
    allocation: { bond: 0, worldIndex: 1, domesticIndex: 0, growthStock: 0 },
    useNisa: false,
    monthlyDeposit: 0,
    pensionStartAge: RULES_2026.pension.startAge,
  };
}

export function createPlayer(options: CreatePlayerOptions): PlayerState {
  const startAge = options.startAge ?? 18;
  const job = jobById(options.jobId ?? DEFAULT_JOB_ID);
  const wanted = options.education ?? job.education;
  const education = meetsEducation(job, wanted) ? wanted : job.education;
  const studyYears = studyYearsFor(job, education);
  return {
    id: options.id,
    name: options.name,
    age: startAge,
    cash: man(30),
    portfolio: createPortfolio(),
    loans: [],
    career: {
      status: studyYears > 0 ? "student" : "employed",
      education,
      jobId: job.id,
      level: 1,
      exp: 0,
      personal: 1,
      wageIndex: 1,
      jobChangedAt: startAge + studyYears,
      gross: Math.round(levelOf(job, 1).gross * educationFactor(job, education)),
      graduateAge: startAge + studyYears,
      employeeMonths: 0,
      earningsTotal: 0,
      pensionPaidMonths: 0,
      pensionDeferredAges: [],
      pensionUnpaidMonths: 0,
      lastUnpaidAge: null,
      // イベントに会わなければ、学生納付特例を申請した扱いにする。
      studentPension: "deferred",
      pensionStartedAt: null,
      retireAge: job.kind === "selfEmployed" ? 100 : 65,
    },
    family: { married: false, spouseGross: 0, childAges: [] },
    housing: { kind: "parents", rent: 0, homeValue: 0 },
    insurance: {
      medical: false,
      life: false,
      fire: false,
      heavy: false,
      liability: false,
      earthquake: false,
    },
    lifestyle: 0,
    streams: [],
    happiness: BASE_HAPPINESS,
    happinessFromEvents: 0,
    plan: defaultPlan(),
    flags: [],
    lessons: [],
    stats: {
      taxPaid: 0,
      interestPaid: 0,
      scamLoss: 0,
      forcedSales: 0,
      revolvingYears: 0,
      speculationGain: 0,
    },
    history: [],
    nextLoanId: 1,
  };
}

export function totalDebt(p: PlayerState): Yen {
  let total = 0;
  for (const loan of p.loans) total += loan.balance;
  return total;
}

export function hasFlag(p: PlayerState, flag: string): boolean {
  return p.flags.includes(flag);
}

export function hasStream(p: PlayerState, id: string): boolean {
  return p.streams.some((stream) => stream.id === id && stream.yearsLeft > 0);
}

export function addFlag(p: PlayerState, flag: string): void {
  if (!p.flags.includes(flag)) p.flags.push(flag);
}
