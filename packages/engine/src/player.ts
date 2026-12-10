import type { Loan } from "./loan";
import { man, type Yen } from "./money";
import { createPortfolio, type InvestAssetId, type Portfolio } from "./portfolio";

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

export type Education = "highSchool" | "vocational" | "university";
export const EDUCATION_LABEL: Record<Education, string> = {
  highSchool: "高校卒業後に就職",
  vocational: "専門学校（2年）",
  university: "大学（4年）",
};

export type LivingLevel = "frugal" | "standard" | "comfortable";
export const LIVING_LABEL: Record<LivingLevel, string> = {
  frugal: "節約",
  standard: "ふつう",
  comfortable: "ゆとり",
};

export interface YearPlan {
  living: LivingLevel;
  /** 毎月の積立額（給料日に先取りする） */
  monthlyInvest: Yen;
  /** 積立の配分（合計が1でなくてもよい。比率として使う） */
  allocation: Record<InvestAssetId, number>;
  /** NISA口座を使うか（口座を開くまでは false） */
  useNisa: boolean;
  /** 毎月の定期預金への積立 */
  monthlyDeposit: Yen;
}

export type CareerStatus = "student" | "employed" | "retired";

export interface Career {
  status: CareerStatus;
  education: Education;
  /** 額面年収。学生の間は卒業後の見込み額。 */
  gross: Yen;
  graduateAge: number;
  /** 厚生年金に入っていた月数 */
  employeeMonths: number;
  /** 厚生年金加入中の額面年収の合計（平均を出すため） */
  earningsTotal: Yen;
  retireAge: number;
}

export interface Family {
  married: boolean;
  /** 配偶者の額面年収（0なら専業） */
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
  happiness: number;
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
  streams: Stream[];
  /** 0〜100 */
  happiness: number;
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
  education: Education;
  startAge?: number;
}

const STARTING_GROSS: Record<Education, Yen> = {
  highSchool: man(250),
  vocational: man(280),
  university: man(320),
};

const STUDY_YEARS: Record<Education, number> = {
  highSchool: 0,
  vocational: 2,
  university: 4,
};

export function defaultPlan(): YearPlan {
  return {
    living: "standard",
    monthlyInvest: 0,
    allocation: { bond: 0, worldIndex: 1, domesticIndex: 0, growthStock: 0 },
    useNisa: false,
    monthlyDeposit: 0,
  };
}

export function createPlayer(options: CreatePlayerOptions): PlayerState {
  const startAge = options.startAge ?? 18;
  const studyYears = STUDY_YEARS[options.education];
  return {
    id: options.id,
    name: options.name,
    age: startAge,
    cash: man(30),
    portfolio: createPortfolio(),
    loans: [],
    career: {
      status: studyYears > 0 ? "student" : "employed",
      education: options.education,
      gross: STARTING_GROSS[options.education],
      graduateAge: startAge + studyYears,
      employeeMonths: 0,
      earningsTotal: 0,
      retireAge: 65,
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
    streams: [],
    happiness: 50,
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

export function addFlag(p: PlayerState, flag: string): void {
  if (!p.flags.includes(flag)) p.flags.push(flag);
}
