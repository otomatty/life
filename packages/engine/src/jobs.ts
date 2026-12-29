import { man, type Yen } from "./money";

/**
 * 職業の一覧。年収や昇進の早さは、遊びやすさと学びやすさで決めたゲーム用の目安で、
 * 実際の平均年収ではない（画面にもそう表示する）。金額は開始時点の物価・額面の年収。
 * 実在の会社名は出さない。
 */

export type Education = "highSchool" | "vocational" | "university";

export const EDUCATION_RANK: Record<Education, number> = {
  highSchool: 0,
  vocational: 1,
  university: 2,
};

/** 学歴が職業の条件より高いときの年収の上乗せ（会社員などで使う） */
export const EDUCATION_PREMIUM: Record<Education, number> = {
  highSchool: 1,
  vocational: 1.1,
  university: 1.25,
};

/**
 * 働き方。税・社会保険・年金・退職金が変わる。
 * - employee: 会社員（厚生年金・雇用保険あり、退職金あり）
 * - public: 公務員（景気の影響を受けにくい）
 * - selfEmployed: 自営業・フリーランス（国民年金と国民健康保険、退職金なし、定年なし）
 */
export type JobKind = "employee" | "public" | "selfEmployed";

export const JOB_KIND_LABEL: Record<JobKind, string> = {
  employee: "会社員",
  public: "公務員",
  selfEmployed: "自営業・フリーランス",
};

export type JobCategory =
  | "office"
  | "service"
  | "craft"
  | "care"
  | "public"
  | "professional"
  | "creative"
  | "business"
  | "sports";

export const JOB_CATEGORY_LABEL: Record<JobCategory, string> = {
  office: "オフィス",
  service: "接客・サービス",
  craft: "ものづくり・現場",
  care: "医療・福祉・保育",
  public: "公務・教育",
  professional: "専門職",
  creative: "クリエイティブ",
  business: "独立・経営",
  sports: "スポーツ",
};

export type JobRisk = "low" | "middle" | "high";
export const JOB_RISK_LABEL: Record<JobRisk, string> = {
  low: "安定",
  middle: "ふつう",
  high: "ハイリスク・ハイリターン",
};

export interface JobLevel {
  title: string;
  /** そのレベルの額面年収（開始時点の物価） */
  gross: Yen;
}

export interface Job {
  id: string;
  name: string;
  category: JobCategory;
  kind: JobKind;
  risk: JobRisk;
  description: string;
  /** 就くのに必要な学歴 */
  education: Education;
  /** 学歴に加えて必要な勉強の年数（6年制の学部、大学院など） */
  trainingYears: number;
  /** 在学中の学費（年額）。指定がなければ学歴ごとの目安を使う。 */
  tuitionPerYear?: Yen;
  /** 学歴が条件より高いと年収が上がるか */
  educationPremium: boolean;
  /** レベル1〜6 */
  levels: readonly [JobLevel, JobLevel, JobLevel, JobLevel, JobLevel, JobLevel];
  /** 経験値のたまりやすさ（1が標準） */
  expRate: number;
  /**
   * レベルアップに挑戦したときに成功する確率（1なら必ず上がる）。
   * 1より小さい職業は「壁」があり、上のレベルほど越えにくくなる。
   */
  breakthrough: number;
  /** 人気や業績が落ちて、レベルが1つ下がる確率（1年あたり。レベル3以上で起きる） */
  slump: number;
  /** 年ごとの収入のブレの大きさ（0ならブレなし） */
  volatility: number;
  /** 景気の影響の受けやすさ（0〜1） */
  cyclicality: number;
  /** 職を失うリスクの倍率（会社員の標準が1） */
  layoffRisk: number;
  /** 就いた年のやりがい・負担による幸福度の変化。続けるほど慣れて小さくなる。 */
  happiness: number;
  /** 社会人になってから転職で就けるか */
  midCareer: boolean;
  /** 転職するときの学び直し・開業の費用 */
  retrainCost: Yen;
  /** 年齢で続けられなくなる職業（スポーツ選手など）の引退年齢と次の職業 */
  exit?: { age: number; to: string };
}

const L = (title: string, grossMan: number): JobLevel => ({ title, gross: man(grossMan) });

type JobInput = Partial<Job> & Pick<Job, "id" | "name" | "category" | "description" | "levels">;

function job(input: JobInput): Job {
  return {
    kind: "employee",
    risk: "middle",
    education: "highSchool",
    trainingYears: 0,
    educationPremium: false,
    expRate: 1,
    breakthrough: 1,
    slump: 0,
    volatility: 0,
    cyclicality: 0.2,
    layoffRisk: 1,
    happiness: 0,
    midCareer: true,
    retrainCost: 0,
    ...input,
  };
}

export const JOB_LIST: readonly Job[] = [
  // ───────── オフィス ─────────
  job({
    id: "office",
    name: "会社員（事務・企画）",
    category: "office",
    description: "会社で事務や企画の仕事をする。収入は安定していて、学歴が高いと初任給が上がる。",
    educationPremium: true,
    levels: [
      L("新入社員", 250),
      L("若手社員", 300),
      L("主任", 360),
      L("係長", 440),
      L("課長", 540),
      L("部長", 660),
    ],
  }),
  job({
    id: "sales",
    name: "営業",
    category: "office",
    description: "商品やサービスを売る。成績と景気で収入が上下しやすいが、伸びしろも大きい。",
    educationPremium: true,
    volatility: 0.12,
    cyclicality: 0.8,
    levels: [
      L("新人営業", 260),
      L("営業担当", 320),
      L("エース営業", 400),
      L("営業主任", 500),
      L("営業課長", 640),
      L("営業部長", 820),
    ],
  }),
  job({
    id: "engineer",
    name: "ITエンジニア",
    category: "office",
    description: "ソフトウェアやシステムを作る。学び続けるほどレベルが上がりやすい。",
    education: "vocational",
    educationPremium: true,
    expRate: 1.1,
    cyclicality: 0.3,
    retrainCost: man(60),
    levels: [
      L("見習いプログラマー", 290),
      L("プログラマー", 360),
      L("エンジニア", 450),
      L("シニアエンジニア", 560),
      L("テックリード", 690),
      L("技術責任者", 860),
    ],
  }),
  job({
    id: "banker",
    name: "金融（銀行員）",
    category: "office",
    description: "お金を預かり、貸す仕事。収入は高めだが、景気の影響を受ける。",
    education: "university",
    cyclicality: 0.5,
    midCareer: false,
    levels: [
      L("新人行員", 350),
      L("窓口・融資担当", 440),
      L("主任", 550),
      L("支店長代理", 680),
      L("課長", 850),
      L("支店長", 1050),
    ],
  }),
  // ───────── 接客・サービス ─────────
  job({
    id: "retail",
    name: "販売スタッフ",
    category: "service",
    description: "お店で接客と販売をする。未経験から始めやすく、店長や本部を目指せる。",
    levels: [
      L("スタッフ", 220),
      L("売場リーダー", 260),
      L("副店長", 310),
      L("店長", 370),
      L("エリアマネージャー", 450),
      L("本部長", 560),
    ],
  }),
  job({
    id: "cook",
    name: "料理人",
    category: "service",
    description: "飲食店で料理を作る。下積みは長いが、腕が上がれば独立の道もある。",
    education: "vocational",
    happiness: 1,
    cyclicality: 0.4,
    retrainCost: man(120),
    levels: [
      L("見習い", 210),
      L("調理担当", 260),
      L("部門シェフ", 320),
      L("副料理長", 400),
      L("料理長", 500),
      L("総料理長", 650),
    ],
  }),
  job({
    id: "beautician",
    name: "美容師",
    category: "service",
    description: "髪を切り、整える。指名が増えるほど収入が上がる。",
    education: "vocational",
    happiness: 1,
    retrainCost: man(150),
    levels: [
      L("アシスタント", 200),
      L("スタイリスト", 260),
      L("トップスタイリスト", 330),
      L("副店長", 410),
      L("店長", 500),
      L("ディレクター", 620),
    ],
  }),
  job({
    id: "driver",
    name: "配送ドライバー",
    category: "service",
    description: "荷物を運ぶ。体力は使うが、始めやすく収入も安定している。",
    levels: [
      L("新人ドライバー", 270),
      L("ドライバー", 310),
      L("ベテランドライバー", 350),
      L("班長", 400),
      L("運行管理者", 450),
      L("営業所長", 520),
    ],
  }),
  job({
    id: "instructor",
    name: "スポーツインストラクター",
    category: "sports",
    description: "ジムやスクールで運動を教える。体を動かすのが好きな人に向く。",
    happiness: 1,
    levels: [
      L("アシスタント", 240),
      L("インストラクター", 280),
      L("チーフ", 330),
      L("マネージャー", 390),
      L("支配人", 460),
      L("統括マネージャー", 540),
    ],
  }),
  // ───────── ものづくり・現場 ─────────
  job({
    id: "factory",
    name: "製造スタッフ",
    category: "craft",
    description: "工場でものを作る。技能を積み重ねて、現場をまとめる立場になっていく。",
    cyclicality: 0.4,
    levels: [
      L("作業員", 250),
      L("熟練工", 290),
      L("班長", 340),
      L("職長", 400),
      L("製造課長", 470),
      L("工場長", 560),
    ],
  }),
  job({
    id: "construction",
    name: "建設・大工",
    category: "craft",
    description: "家や建物を建てる。腕が上がると収入も大きく伸びる。景気の影響を受けやすい。",
    cyclicality: 0.6,
    levels: [
      L("見習い", 260),
      L("職人", 320),
      L("熟練職人", 390),
      L("職長", 470),
      L("現場監督", 570),
      L("親方", 700),
    ],
  }),
  job({
    id: "farmer",
    name: "農家",
    category: "craft",
    kind: "selfEmployed",
    description: "野菜や果物を育てて売る。天候で収入が大きく変わるが、定年がない。",
    volatility: 0.25,
    cyclicality: 0,
    layoffRisk: 0,
    happiness: 1,
    retrainCost: man(200),
    levels: [
      L("新規就農", 200),
      L("一人前の農家", 260),
      L("ベテラン農家", 330),
      L("直売も手がける", 410),
      L("ブランド農家", 500),
      L("農園経営者", 620),
    ],
  }),
  // ───────── 医療・福祉・保育 ─────────
  job({
    id: "nurse",
    name: "看護師",
    category: "care",
    description: "病院などで患者を支える。資格があり、景気に左右されにくい。",
    education: "vocational",
    trainingYears: 1,
    cyclicality: 0,
    layoffRisk: 0.1,
    midCareer: false,
    levels: [
      L("新人看護師", 330),
      L("看護師", 390),
      L("リーダー看護師", 440),
      L("主任", 500),
      L("看護師長", 570),
      L("看護部長", 660),
    ],
  }),
  job({
    id: "caregiver",
    name: "介護福祉士",
    category: "care",
    description: "高齢の人や障害のある人の生活を支える。人の役に立つ実感が大きい。",
    education: "vocational",
    cyclicality: 0,
    layoffRisk: 0.2,
    happiness: 1,
    retrainCost: man(80),
    levels: [
      L("介護職員", 260),
      L("ユニットリーダー", 300),
      L("主任", 340),
      L("ケアマネジャー", 390),
      L("副施設長", 440),
      L("施設長", 500),
    ],
  }),
  job({
    id: "nursery",
    name: "保育士",
    category: "care",
    description: "保育園で子どもの成長を見守る。資格があり、仕事は見つけやすい。",
    education: "vocational",
    cyclicality: 0,
    layoffRisk: 0.2,
    happiness: 1,
    retrainCost: man(80),
    levels: [
      L("新人保育士", 250),
      L("保育士", 290),
      L("クラスリーダー", 330),
      L("主任保育士", 380),
      L("副園長", 430),
      L("園長", 500),
    ],
  }),
  job({
    id: "pharmacist",
    name: "薬剤師",
    category: "care",
    description: "薬を調剤し、飲み方を説明する。6年制の大学を出る必要がある。",
    education: "university",
    trainingYears: 2,
    tuitionPerYear: man(180),
    cyclicality: 0,
    layoffRisk: 0.1,
    midCareer: false,
    levels: [
      L("新人薬剤師", 420),
      L("薬剤師", 480),
      L("管理薬剤師", 540),
      L("薬局長", 600),
      L("エリアマネージャー", 680),
      L("薬剤部長", 780),
    ],
  }),
  job({
    id: "doctor",
    name: "医師",
    category: "care",
    description: "病気やけがを治す。学ぶ期間が長く学費も高いが、収入は大きい。仕事は激務。",
    education: "university",
    trainingYears: 2,
    tuitionPerYear: man(250),
    cyclicality: 0,
    layoffRisk: 0,
    happiness: -1,
    expRate: 0.9,
    midCareer: false,
    levels: [
      L("研修医", 500),
      L("専攻医", 800),
      L("医師", 1100),
      L("医長", 1350),
      L("部長", 1600),
      L("院長", 1900),
    ],
  }),
  // ───────── 公務・教育 ─────────
  job({
    id: "civil",
    name: "公務員",
    category: "public",
    kind: "public",
    risk: "low",
    description: "役所などで住民のための仕事をする。景気に左右されず、収入が安定している。",
    educationPremium: true,
    cyclicality: 0,
    layoffRisk: 0,
    midCareer: false,
    levels: [
      L("主事", 250),
      L("主任", 295),
      L("係長", 345),
      L("課長補佐", 400),
      L("課長", 470),
      L("部長", 560),
    ],
  }),
  job({
    id: "teacher",
    name: "教師",
    category: "public",
    kind: "public",
    risk: "low",
    description: "学校で子どもに教える。収入は安定している。教員免許が必要。",
    education: "university",
    cyclicality: 0,
    layoffRisk: 0,
    happiness: 1,
    midCareer: false,
    levels: [
      L("新任教諭", 330),
      L("教諭", 400),
      L("学年主任", 470),
      L("主幹教諭", 540),
      L("教頭", 620),
      L("校長", 720),
    ],
  }),
  // ───────── 専門職 ─────────
  job({
    id: "lawyer",
    name: "弁護士",
    category: "professional",
    description: "法律で人や会社を助ける。大学のあとに法科大学院で学ぶ。収入は実力しだい。",
    education: "university",
    trainingYears: 2,
    tuitionPerYear: man(140),
    volatility: 0.15,
    cyclicality: 0.3,
    layoffRisk: 0.3,
    midCareer: false,
    levels: [
      L("新人弁護士", 480),
      L("アソシエイト", 650),
      L("中堅弁護士", 850),
      L("シニア弁護士", 1100),
      L("パートナー", 1450),
      L("代表弁護士", 1900),
    ],
  }),
  job({
    id: "designer",
    name: "デザイナー",
    category: "creative",
    description: "広告やウェブ、商品の見た目を作る。経験を積むと独立もしやすい。",
    education: "vocational",
    retrainCost: man(60),
    cyclicality: 0.4,
    levels: [
      L("アシスタント", 240),
      L("デザイナー", 300),
      L("中堅デザイナー", 370),
      L("シニアデザイナー", 460),
      L("アートディレクター", 570),
      L("クリエイティブディレクター", 720),
    ],
  }),
  // ───────── 独立・経営 ─────────
  job({
    id: "freelancer",
    name: "フリーランス",
    category: "business",
    kind: "selfEmployed",
    description: "会社に属さず、自分の技能で仕事を受ける。収入は上下するが、実力しだいで伸びる。",
    volatility: 0.25,
    cyclicality: 0.5,
    layoffRisk: 0,
    breakthrough: 0.7,
    slump: 0.03,
    happiness: 1,
    levels: [
      L("駆け出し", 250),
      L("仕事が回りはじめた", 350),
      L("指名で仕事が来る", 470),
      L("売れっ子", 610),
      L("第一人者", 780),
      L("小さな会社の代表", 1000),
    ],
  }),
  job({
    id: "shopOwner",
    name: "お店のオーナー",
    category: "business",
    kind: "selfEmployed",
    risk: "high",
    description: "飲食店や美容室などを自分で開く。開業資金が必要で、うまくいけば大きく伸びる。",
    volatility: 0.35,
    cyclicality: 0.7,
    layoffRisk: 0,
    breakthrough: 0.56,
    slump: 0.05,
    happiness: 1,
    retrainCost: man(500),
    levels: [
      L("開店したばかり", 200),
      L("常連がついた", 330),
      L("繁盛店", 560),
      L("2号店を出店", 1000),
      L("人気チェーン", 1700),
      L("地域の名店グループ", 2800),
    ],
  }),
  job({
    id: "founder",
    name: "起業家",
    category: "business",
    kind: "selfEmployed",
    risk: "high",
    description:
      "自分で会社を作る。最初の収入は少なく、壁を越えられないことも多い。成功すれば桁違いに伸びる。",
    volatility: 0.35,
    cyclicality: 1,
    layoffRisk: 0,
    breakthrough: 0.54,
    slump: 0.06,
    expRate: 1.3,
    happiness: 1,
    retrainCost: man(300),
    levels: [
      L("創業したばかり", 170),
      L("最初のお客さんがついた", 290),
      L("黒字になった", 560),
      L("社員が増えた", 1400),
      L("急成長中", 3200),
      L("上場企業の社長", 7000),
    ],
  }),
  // ───────── クリエイティブ・スポーツ（ハイリスク・ハイリターン） ─────────
  job({
    id: "creator",
    name: "動画クリエイター",
    category: "creative",
    kind: "selfEmployed",
    risk: "high",
    description: "動画を作って配信する。人気が出るまでは収入が少なく、人気しだいで大きく変わる。",
    volatility: 0.4,
    cyclicality: 0.5,
    layoffRisk: 0,
    breakthrough: 0.66,
    slump: 0.05,
    expRate: 1.4,
    happiness: 1,
    levels: [
      L("始めたばかり", 120),
      L("固定ファンがついた", 240),
      L("収益が安定", 480),
      L("人気クリエイター", 950),
      L("トップクリエイター", 1900),
      L("誰もが知る存在", 3800),
    ],
  }),
  job({
    id: "artist",
    name: "漫画家・イラストレーター",
    category: "creative",
    kind: "selfEmployed",
    risk: "high",
    description: "作品を描いて発表する。連載やヒットをつかめるかで収入が大きく変わる。",
    volatility: 0.3,
    cyclicality: 0.2,
    layoffRisk: 0,
    breakthrough: 0.63,
    slump: 0.04,
    expRate: 1.2,
    happiness: 1,
    levels: [
      L("アシスタント", 160),
      L("読み切りが載った", 260),
      L("連載を持った", 460),
      L("人気作家", 900),
      L("ヒット作家", 1800),
      L("国民的作家", 3600),
    ],
  }),
  job({
    id: "musician",
    name: "ミュージシャン",
    category: "creative",
    kind: "selfEmployed",
    risk: "high",
    description: "音楽を作り、演奏する。売れるまではアルバイトとの両立が多い。",
    volatility: 0.35,
    cyclicality: 0.4,
    layoffRisk: 0,
    breakthrough: 0.63,
    slump: 0.05,
    expRate: 1.3,
    happiness: 1,
    levels: [
      L("ライブハウスで活動", 140),
      L("ファンが増えた", 240),
      L("メジャーデビュー", 450),
      L("ツアーが満員", 900),
      L("ヒット曲が出た", 1900),
      L("トップアーティスト", 4000),
    ],
  }),
  job({
    id: "athlete",
    name: "プロスポーツ選手",
    category: "sports",
    kind: "selfEmployed",
    risk: "high",
    description:
      "競技で活躍して収入を得る。活躍すれば高収入だが、選手でいられる期間は短く、34歳で引退する。",
    volatility: 0.3,
    cyclicality: 0.2,
    layoffRisk: 0,
    breakthrough: 0.42,
    slump: 0.04,
    expRate: 2,
    happiness: 1,
    midCareer: false,
    exit: { age: 34, to: "instructor" },
    levels: [
      L("育成選手", 260),
      L("控え選手", 450),
      L("レギュラー", 900),
      L("主力選手", 1800),
      L("スター選手", 3600),
      L("日本代表のエース", 7000),
    ],
  }),
];

export const JOBS: Readonly<Record<string, Job>> = Object.fromEntries(
  JOB_LIST.map((j) => [j.id, j]),
);

export const DEFAULT_JOB_ID = "office";
export const MAX_JOB_LEVEL = 6;

export function findJob(id: string): Job | undefined {
  return JOBS[id];
}

export function jobById(id: string): Job {
  const found = JOBS[id];
  if (!found) throw new RangeError(`職業が見つかりません: ${id}`);
  return found;
}

/** 次のレベルに上がるために必要な経験値（今のレベルが level のとき）。普通に働くと1年で10たまる。 */
const EXP_TO_NEXT = [30, 40, 60, 80, 110] as const;

export function expToNext(level: number): number {
  return EXP_TO_NEXT[level - 1] ?? Number.POSITIVE_INFINITY;
}

/** 今のレベルから次に上がれる確率。壁のある職業は、上のレベルほど越えにくい。 */
export function breakthroughChance(job: Job, level: number): number {
  if (job.breakthrough >= 1) return 1;
  return Math.max(0.05, job.breakthrough * 0.85 ** (level - 1));
}

export function levelOf(job: Job, level: number): JobLevel {
  const index = Math.min(MAX_JOB_LEVEL, Math.max(1, Math.round(level))) - 1;
  return job.levels[index] ?? job.levels[0];
}

/** 学歴の条件を満たしているか */
export function meetsEducation(job: Job, education: Education): boolean {
  return EDUCATION_RANK[education] >= EDUCATION_RANK[job.education];
}

/** 学歴による年収の上乗せ（条件より高い学歴のぶん） */
export function educationFactor(job: Job, education: Education): number {
  if (!job.educationPremium) return 1;
  return Math.max(1, EDUCATION_PREMIUM[education] / EDUCATION_PREMIUM[job.education]);
}

/** その職業で卒業までにかかる年数（学歴＋追加の勉強） */
export const STUDY_YEARS: Record<Education, number> = {
  highSchool: 0,
  vocational: 2,
  university: 4,
};

export function studyYearsFor(job: Job, education: Education): number {
  return STUDY_YEARS[education] + job.trainingYears;
}
