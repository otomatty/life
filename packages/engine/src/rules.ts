import { man, type Yen } from "./money";

/**
 * 制度のパラメータ。制度は毎年変わるので、数値はすべてここに集め、年度ごとに差し替えられるようにする。
 * ゲーム用の「簡易モデル」であり、実際の税額・年金額の計算には使えない（画面にもそう表示する）。
 *
 * 出典（2026年12月確認）:
 * - NISA年間枠: 生命保険文化センター「NISA(少額投資非課税制度)について知りたい」
 *   https://www.jili.or.jp/lifeplan/houseeconomy/843.html
 * - 所得税の基礎控除（令和8年分の本則62万円）: 国税庁「令和8年分 年末調整のしかた」
 *   https://www.nta.go.jp/publication/pamph/gensen/nencho2026/pdf/102.pdf
 * - 老齢基礎年金の満額（令和8年度 年額847,300円）: 福岡市「老齢基礎年金」
 *   https://www.city.fukuoka.lg.jp/hofuku/kokuho/hp/nenkin/03-01.html
 *   （月額70,608円: 日本年金機構「令和8年4月分からの年金額等について」）
 * - 国民年金保険料（令和8年度 月額17,920円）: 日本年金機構「国民年金保険料」
 *   https://www.nenkin.go.jp/service/kokunen/hokenryo/hokenryo.html
 * - 青色申告特別控除（令和8年分は最高65万円。令和9年分から変わる予定）: 国税庁 No.2072
 *   https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2072.htm
 */
export interface Rules {
  readonly fiscalYear: number;
  readonly label: string;
  readonly nisa: {
    readonly tsumitateAnnual: Yen;
    readonly growthAnnual: Yen;
    readonly lifetime: Yen;
    readonly growthLifetime: Yen;
    readonly minAge: number;
  };
  /** 上場株式等の譲渡益・配当にかかる税率（所得税15.315%＋住民税5%） */
  readonly capitalGainsTaxRate: number;
  readonly incomeTax: {
    /** 給与所得控除: [収入の上限, 率, 加算額]。最後の行は上限なしの定額。 */
    readonly salaryDeduction: readonly (readonly [Yen, number, Yen])[];
    readonly salaryDeductionMin: Yen;
    readonly salaryDeductionMax: Yen;
    readonly basicDeduction: Yen;
    /** 速算表: [課税所得の上限, 税率, 控除額] */
    readonly brackets: readonly (readonly [Yen, number, Yen])[];
    readonly reconstructionSurtax: number;
  };
  readonly residentTax: {
    readonly basicDeduction: Yen;
    readonly rate: number;
    readonly perCapita: Yen;
  };
  readonly socialInsurance: {
    /** 会社員本人負担の概算率（健康保険・厚生年金・雇用保険の合計） */
    readonly employeeRate: number;
    /** 40歳以上で加わる介護保険の概算率 */
    readonly longTermCareRate: number;
    /** 標準報酬の上限を年収で近似した値 */
    readonly annualCap: Yen;
  };
  readonly pension: {
    readonly basicFull: Yen;
    readonly basicFullMonths: number;
    /** 報酬比例部分の乗率（平成15年4月以降の加入期間） */
    readonly earningsRelatedRate: number;
    readonly startAge: number;
    /** 年金にかかる税・保険料の概算（受取額に対する割合） */
    readonly netRatio: number;
  };
  readonly selfEmployed: {
    /** 国民年金保険料（年額。20〜59歳が納める） */
    readonly nationalPensionAnnual: Yen;
    /** 青色申告特別控除（e-Taxで申告した場合の最高額） */
    readonly blueReturnDeduction: Yen;
  };
}

export const RULES_2026: Rules = {
  fiscalYear: 2026,
  label: "2026年度の制度をもとにした簡易モデル",
  nisa: {
    tsumitateAnnual: man(120),
    growthAnnual: man(240),
    lifetime: man(1800),
    growthLifetime: man(1200),
    minAge: 18,
  },
  capitalGainsTaxRate: 0.20315,
  incomeTax: {
    salaryDeduction: [
      [man(190), 0, man(65)],
      [man(360), 0.3, man(8)],
      [man(660), 0.2, man(44)],
      [man(850), 0.1, man(110)],
    ],
    salaryDeductionMin: man(65),
    salaryDeductionMax: man(195),
    basicDeduction: man(62),
    brackets: [
      [man(195), 0.05, 0],
      [man(330), 0.1, 97_500],
      [man(695), 0.2, 427_500],
      [man(900), 0.23, 636_000],
      [man(1800), 0.33, 1_536_000],
      [man(4000), 0.4, 2_796_000],
      [Number.POSITIVE_INFINITY, 0.45, 4_796_000],
    ],
    reconstructionSurtax: 0.021,
  },
  residentTax: {
    basicDeduction: man(43),
    rate: 0.1,
    perCapita: 5_000,
  },
  socialInsurance: {
    employeeRate: 0.147,
    longTermCareRate: 0.008,
    annualCap: man(1200),
  },
  pension: {
    basicFull: 847_300,
    basicFullMonths: 480,
    earningsRelatedRate: 5.481 / 1000,
    startAge: 65,
    netRatio: 0.9,
  },
  selfEmployed: {
    nationalPensionAnnual: 17_920 * 12,
    blueReturnDeduction: man(65),
  },
};
