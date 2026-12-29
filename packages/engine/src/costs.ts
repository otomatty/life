import type { Education } from "./jobs";
import { man, type Yen } from "./money";
import type { LivingLevel, StudyLevel } from "./player";

/**
 * 生活費・教育費などのゲーム用の目安（開始時点の物価）。
 * 実際の平均額ではなく、遊びやすさと学びやすさで決めた値。毎年の物価上昇で自動的に増える。
 */
export const COSTS = {
  /**
   * 1人暮らしの年間生活費（住居費を除く）の最低ライン。
   * 収入が増えると、下の lifestyle の割合で生活費も増えていく。
   */
  living: { frugal: man(110), standard: man(170), comfortable: man(240) } satisfies Record<
    LivingLevel,
    Yen
  >,
  /**
   * 収入に合わせて上がる生活水準。
   * 生活費（住居費・教育費などを除く）は「世帯の手取りに対する割合」で決まり、
   * 上げるのは早く、下げるのはゆっくり（一度上げた暮らしは下げにくい）。
   */
  lifestyle: {
    /** 世帯の手取り（開始時点の物価）のうち、暮らしに使う割合 */
    share: { frugal: 0.42, standard: 0.55, comfortable: 0.7 } satisfies Record<LivingLevel, number>,
    /** 手取りがこの額を超えた分は、使う割合が半分になる（高収入ほど使い切れない） */
    highIncome: man(1200),
    highIncomeFactor: 0.5,
    /** 目標との差を1年でどれだけ詰めるか（上げる時・下げる時） */
    up: 0.5,
    down: 0.2,
  },
  /** 配偶者は本人と同い年で、仕事をしている場合は22〜64歳に働いたとみなす。 */
  spouseWork: { startAge: 22, endAge: 65 },
  /** 治療や通院などが続く場合のゲーム用の負担 */
  injuryCare: { annual: man(80), years: 5, happiness: -8 },
  /** 学生（実家暮らし）の年間生活費 */
  studentLiving: man(60),
  /** 結婚後の生活費の倍率 */
  marriedMultiplier: 1.6,
  /** 子ども1人あたりの基本的な生活費 */
  childBase: man(40),
  /** 子どもの年齢ごとの教育費（年額） */
  education: (age: number): Yen => {
    if (age < 3) return 0;
    if (age < 7) return man(15);
    if (age < 13) return man(30);
    if (age < 16) return man(50);
    if (age < 19) return man(65);
    if (age < 23) return man(150);
    return 0;
  },
  /** 子どもが独立する年齢 */
  childIndependentAge: 23,
  tuition: { highSchool: 0, vocational: man(120), university: man(110) } satisfies Record<
    Education,
    Yen
  >,
  /** 在学中の親からの支援（年額） */
  parentSupport: man(100),
  /** 在学中のアルバイト収入（年額・手取り） */
  partTime: man(60),
  /** 実家に入れるお金（就職後・年額） */
  parentsContribution: man(36),
  /** 1人暮らしを始めたときの家賃（年額） */
  rentSingle: man(72),
  rentFamily: man(130),
  /** 持ち家の固定資産税・修繕の積立（住宅価格に対する年率） */
  homeUpkeepRate: 0.012,
  /** 住宅の価値の目減り（年率） */
  homeDepreciation: 0.012,
  premiums: {
    medical: man(4),
    life: man(6),
    fire: man(3),
    heavy: man(36),
    liability: 2_000,
    earthquake: man(2),
  },
  /** 退職金（勤続年数×退職前の年収×この率） */
  severanceRate: { employee: 0.075, public: 0.09 },
  /** 自営業は定年がない（ゲームの終わりまで働ける） */
  selfEmployedRetireAge: 100,
  /** 学歴が足りない職業に転職するときの、学び直しの費用 */
  reskillCost: man(150),
  /**
   * 自営業の国民健康保険料の概算（所得に対する率と上限）。
   * 実際は自治体や世帯で大きく違うので、ゲーム用の目安。
   */
  nationalHealth: { rate: 0.1, cap: man(100), min: man(6) },
  /** 在学中に学費が足りない分を借りる奨学金（貸与型）の金利と返済年数 */
  studentLoan: { rate: 0.01, years: 20 },
  /** リボ払いの手数料（実質年率） */
  revolvingRate: 0.15,
} as const;

/** はじめの幸福度。時間がたつと、この値に近づく。 */
export const BASE_HAPPINESS = 50;

/** 生活水準ごとの幸福度の変化（1年あたり） */
export const LIVING_HAPPINESS: Record<LivingLevel, number> = {
  frugal: -1,
  standard: 0,
  comfortable: 1,
};

/**
 * 仕事への慣れを表すゲーム用の目安。実際の測定値ではない。
 * 効果の2割は残り、それを超える分には毎年、残りの25%ずつ慣れていく。
 */
export const JOB_ADAPTATION = { yearly: 0.75, floor: 0.2 } as const;

/** 学びへの投資（毎年の計画で選ぶ）。お金と時間を使うが、経験値が早くたまる。 */
export const STUDY_PLAN: Record<StudyLevel, { cost: Yen; exp: number; happiness: number }> = {
  none: { cost: 0, exp: 0, happiness: 0 },
  light: { cost: man(12), exp: 3, happiness: 0 },
  serious: { cost: man(36), exp: 6, happiness: -1 },
};
