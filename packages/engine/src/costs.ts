import { man, type Yen } from "./money";
import type { Education, LivingLevel } from "./player";

/**
 * 生活費・教育費などのゲーム用の目安（開始時点の物価）。
 * 実際の平均額ではなく、遊びやすさと学びやすさで決めた値。毎年の物価上昇で自動的に増える。
 */
export const COSTS = {
  /** 1人暮らしの年間生活費（住居費を除く） */
  living: { frugal: man(130), standard: man(170), comfortable: man(240) } satisfies Record<
    LivingLevel,
    Yen
  >,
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
  rentSingle: man(84),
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
  severanceRate: 0.075,
  /** リボ払いの手数料（実質年率） */
  revolvingRate: 0.15,
} as const;

/** 生活水準ごとの幸福度の変化（1年あたり） */
export const LIVING_HAPPINESS: Record<LivingLevel, number> = {
  frugal: -2,
  standard: 0,
  comfortable: 2,
};

/** 年齢ごとの昇給率の目安 */
export function baseRaise(age: number): number {
  if (age < 30) return 0.035;
  if (age < 40) return 0.025;
  if (age < 50) return 0.015;
  return 0;
}
