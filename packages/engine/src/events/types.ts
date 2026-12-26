import type { Loan } from "../loan";
import type { MarketYear, Regime } from "../market";
import type { Yen } from "../money";
import type { Insurance, LivingLevel, PlayerState, Stage, YearPlan } from "../player";
import type { Account, InvestAssetId } from "../portfolio";
import type { Rules } from "../rules";

/** 盤面のマスの種類。止まったマスの種類でイベントの系統が決まる。 */
export const SQUARE_KINDS = [
  "bonus",
  "expense",
  "life",
  "career",
  "market",
  "risk",
  "trap",
] as const;
export type SquareKind = (typeof SQUARE_KINDS)[number];

export const SQUARE_LABEL: Record<SquareKind, string> = {
  bonus: "臨時収入",
  expense: "出費",
  life: "ライフイベント",
  career: "しごと",
  market: "マーケット",
  risk: "もしも",
  trap: "もうけ話",
};

/** 学習の分類（金融庁の高校向け教材の章立てに合わせる） */
export type Topic = "household" | "spend" | "prepare" | "grow" | "borrow" | "fraud" | "career";

export const TOPIC_LABEL: Record<Topic, string> = {
  household: "家計管理とライフプラン",
  spend: "使う",
  prepare: "備える",
  grow: "貯める・増やす",
  borrow: "借りる",
  fraud: "金融トラブル",
  career: "働く",
};

/**
 * 選択肢の性格。AIの対戦相手やバランス検証の自動プレイが使う。
 * 画面には出さない（正解を教えてしまわないため）。
 */
export type ChoiceTag = "prudent" | "neutral" | "risky" | "panic" | "scam";

export interface EventContext {
  /** 今年の市場（値動きは年末の決算で反映される。まだ誰にも見えない） */
  market: MarketYear;
  /** 去年1年間に実際に起きたこと（ニュースとして見えている） */
  news: MarketYear | null;
  rules: Rules;
}

/**
 * 成功する確率を、その人の状況で上下させる条件。
 * 「準備と見きわめで結果が変わる」ことを表す（経験を積んでからの独立、過熱した相場を避ける、など）。
 */
export interface Odds {
  /** 職業のレベルが1上がるごとの上乗せ */
  perLevel?: number;
  /** 持っているフラグごとの上乗せ */
  flags?: Readonly<Record<string, number>>;
  /** 去年の景気（ニュース）ごとの上乗せ */
  news?: Readonly<Partial<Record<Regime, number>>>;
  /** 生活費6か月分の蓄え（現金と預金）があるときの上乗せ */
  buffer?: number;
}

/** 金額は開始時点の物価で書く。適用時に物価の上昇ぶん自動で増える。 */
export type Effect =
  | { type: "cash"; amount: Yen }
  | { type: "cashRatioOfGross"; ratio: number }
  | { type: "happiness"; amount: number }
  | { type: "loan"; loan: Omit<Loan, "id"> }
  | { type: "insurance"; key: keyof Insurance; value: boolean }
  | { type: "insuredLoss"; cost: Yen; insurance: keyof Insurance; coverage: number }
  | { type: "marry"; spouseGross: Yen }
  | { type: "child" }
  | {
      type: "buyHome";
      price: Yen;
      downPayment: Yen;
      rateType: Loan["rateType"];
      rate: number;
      years: number;
    }
  | { type: "salary"; ratio: number }
  | { type: "retire" }
  | { type: "studentPension"; applied: boolean }
  | { type: "payDeferredPension" }
  | { type: "disabilityPension"; years: number }
  | { type: "pensionEstimate" }
  | { type: "flag"; flag: string }
  | { type: "plan"; plan: Partial<Omit<YearPlan, "allocation">> & { living?: LivingLevel } }
  | { type: "allocation"; allocation: Record<InvestAssetId, number> }
  | { type: "monthlyInvestAtLeast"; amount: Yen }
  | { type: "invest"; asset: InvestAssetId; ratioOfCash: number }
  /** 決まった金額（開始時点の物価）で商品を買う */
  | { type: "investAmount"; asset: InvestAssetId; amount: Yen }
  | { type: "toDeposit"; ratioOfCash: number }
  | {
      type: "sellRatio";
      assets: readonly InvestAssetId[];
      ratio: number;
      accounts?: readonly Account[];
    }
  | { type: "lose"; amount: Yen; scam: boolean }
  | { type: "refinanceToFixed"; rate: number; fee: Yen }
  | { type: "prepayMortgage"; ratioOfCash: number }
  | {
      type: "chance";
      probability: number;
      odds?: Odds;
      success: readonly Effect[];
      failure: readonly Effect[];
    }
  /** 経験値を加える（学び・挑戦）。たまるとレベルアップする。 */
  | { type: "exp"; amount: number }
  /** 職業のレベルを直接上下させる（大ヒット・事業の失敗など） */
  | { type: "level"; delta: number }
  /**
   * 職業を変える。level は転職後のレベルの決め方:
   * keep=今のまま、down=1つ下げる、half=およそ半分、数値=そのレベル。
   */
  | { type: "job"; jobId: string; level: "keep" | "down" | "half" | number }
  /** 毎年続くお金の出入りを追加する（同じIDなら置き換え） */
  | { type: "stream"; id: string; label: string; amount: Yen; years: number }
  | { type: "endStream"; id: string }
  /** 実家を出て賃貸に住む */
  | { type: "moveOut" }
  /**
   * 手元のお金の一部で勝負する。当たれば賭けた額が winMultiple 倍に、
   * 外れれば loseMultiple 倍（0なら全部失う）になる。
   */
  | {
      type: "speculate";
      ratioOfCash: number;
      winProbability: number;
      odds?: Odds;
      winMultiple: number;
      loseMultiple: number;
    }
  /** 持っている商品の値段をまとめて変える（大化け・不祥事など） */
  | { type: "positionMultiplier"; asset: InvestAssetId; multiplier: number };

export interface EventChoice {
  id: string;
  label: string;
  effects: readonly Effect[];
  /** 選んだあとに出す解説。正解・不正解ではなく、起きたことの理由を説明する。 */
  lesson: string;
  tags: readonly ChoiceTag[];
  available?: (p: PlayerState, ctx: EventContext) => boolean;
}

export interface GameEvent {
  id: string;
  square: SquareKind;
  topic: Topic;
  title: string;
  /** シーンのイラストのキー（assets/scenes/<scene>.avif） */
  scene: string;
  text: string;
  stages: readonly Stage[];
  weight: number;
  /** 一生に一度だけ起きる */
  once?: boolean;
  condition?: (p: PlayerState, ctx: EventContext) => boolean;
  choices: readonly EventChoice[];
}
