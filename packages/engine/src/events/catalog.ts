import { isSalaried } from "../career";
import { COSTS } from "../costs";
import { man } from "../money";
import { deferredPensionCost } from "../pension";
import { hasFlag, type PlayerState, type Stage } from "../player";
import { investedValue } from "../portfolio";
import { DAILY_EVENTS } from "./daily";
import { LIFE_EVENTS } from "./life";
import type { Effect, GameEvent } from "./types";
import { WORK_EVENTS } from "./work";

/**
 * イベントの一覧。金額は開始時点の物価で書く（適用時に物価ぶん増える）。
 * 解説文は「どれが正解か」ではなく「なぜそうなるか」を書く。特定の商品や会社を勧めない。
 */

const ALL: readonly Stage[] = ["start", "twenties", "thirties", "middle", "senior"];
const WORKING: readonly Stage[] = ["twenties", "thirties", "middle"];

const employed = (p: PlayerState): boolean => p.career.status === "employed";
/** 会社員・公務員として雇われている（自営業は含まない） */
const salaried = isSalaried;
const hasInvestments = (p: PlayerState): boolean => investedValue(p.portfolio) > 0;

const injuryCare: readonly Effect[] = [
  {
    type: "stream",
    id: "injury-care",
    label: "治療や通院などの費用",
    amount: -COSTS.injuryCare.annual,
    years: COSTS.injuryCare.years,
  },
  { type: "happiness", amount: COSTS.injuryCare.happiness },
];
const injuryLesson =
  "障害年金には保険料を納めた期間などの条件がある。免除や、申請して支払いを先に延ばした期間は未納に数えない。このゲームでは、納付や猶予の期間が全体の3分の2以上か、直近1年に未納がないかで判定する。";

export const EVENTS: readonly GameEvent[] = [
  {
    id: "pension-catch-up",
    square: "risk",
    topic: "prepare",
    title: "猶予していた年金の保険料",
    scene: "pension-catch-up",
    text: "働き始め、学生の間に支払いを先に延ばした年金の保険料を、今から納めるか考えている。",
    stages: ["start", "twenties"],
    weight: 2,
    once: true,
    condition: (p, { rules }) =>
      employed(p) &&
      p.career.pensionDeferredMonths > 0 &&
      p.age < rules.pension.contributionStartAge + rules.pension.studentCatchUpYears,
    choices: [
      {
        id: "pay",
        label: "まとめて納める",
        effects: [{ type: "payDeferredPension" }],
        tags: ["prudent"],
        available: (p, { rules, market }) =>
          p.cash >= deferredPensionCost(p, rules, market.priceIndex),
        lesson:
          "あとから納めると、将来の年金が一生増える。長く受け取るほど増える総額は大きいが、70歳で終わるこのゲームでは元が取れないこともある。遅れて納めると保険料に加算がつくことがあるが、このゲームでは省いている。",
      },
      {
        id: "wait",
        label: "今は納めない",
        effects: [],
        tags: ["neutral"],
        lesson:
          "今使えるお金を残せる。あとから納めると将来の年金が一生増え、長く受け取るほど増える総額は大きい。70歳で終わるこのゲームでは元が取れないこともある。遅れて納める場合の加算は、このゲームでは省いている。",
      },
    ],
  },
  {
    id: "serious-injury",
    square: "risk",
    topic: "prepare",
    title: "事故で障害が残った",
    scene: "serious-injury",
    text: "事故のあと、治療や通院を続けることになった。これからの費用をどうまかなうか考える。",
    stages: ["start", "twenties"],
    weight: 2,
    once: true,
    condition: (p, { rules }) =>
      p.age >= rules.pension.contributionStartAge && (employed(p) || p.career.status === "student"),
    choices: [
      {
        id: "claim",
        label: "障害年金を請求する",
        effects: [...injuryCare, { type: "disabilityPension", years: COSTS.injuryCare.years }],
        tags: ["prudent"],
        lesson: injuryLesson,
      },
      {
        id: "savings",
        label: "手続きがわからないので、貯金でしのぐ",
        effects: injuryCare,
        tags: ["neutral"],
        lesson: injuryLesson,
      },
    ],
  },
  // ───────── 18〜22歳 ─────────
  {
    id: "first-credit-card",
    square: "life",
    topic: "borrow",
    title: "はじめてのクレジットカード",
    scene: "first-credit-card",
    text: "18歳になり、自分でクレジットカードを作れるようになった。ちょうど欲しかったノートPCがある。",
    stages: ["start", "twenties"],
    weight: 3,
    once: true,
    choices: [
      {
        id: "lump-sum",
        label: "一括払いだけで使う",
        effects: [
          { type: "cash", amount: -man(15) },
          { type: "happiness", amount: 2 },
        ],
        lesson:
          "一括払いなら手数料はかからない。使ったお金は翌月にまとめて引き落とされるので、手元にあるお金の範囲で使うのが基本。",
        tags: ["prudent"],
      },
      {
        id: "revolving",
        label: "リボ払いにして、毎月の支払いを少なくする",
        effects: [
          { type: "happiness", amount: 4 },
          {
            type: "loan",
            loan: {
              kind: "revolving",
              balance: man(30),
              rateType: "fixed",
              rate: 0.15,
              yearsLeft: 0,
              fixedPayment: man(6),
            },
          },
          { type: "cash", amount: -man(30) },
        ],
        lesson:
          "リボ払いは毎月の支払額が一定になるかわりに、残った金額に年15%前後の手数料がかかり続ける。支払いが長引くほど、払う総額がふくらむ。",
        tags: ["risky"],
      },
      {
        id: "no-card",
        label: "カードは作らない",
        effects: [],
        lesson:
          "カードを持たない選択もある。ただし、使った記録（クレジットヒストリー）は将来ローンを組むときの審査に使われることがある。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "scholarship",
    square: "life",
    topic: "borrow",
    title: "奨学金をどうする？",
    scene: "scholarship",
    text: "大学の学費と生活費が少し足りない。奨学金の案内が届いた。",
    stages: ["start"],
    weight: 5,
    once: true,
    condition: (p) => p.career.status === "student",
    choices: [
      {
        id: "borrow",
        label: "貸与型を借りる（4年で320万円）",
        effects: [
          {
            type: "loan",
            loan: {
              kind: "scholarship",
              balance: man(320),
              rateType: "fixed",
              rate: 0.005,
              yearsLeft: 15,
              graceUntilAge: 22,
            },
          },
        ],
        lesson:
          "貸与型の奨学金は借金。卒業後に毎月返していく。金利は低めでも、15年ほど返済が続くことを就職先選びや生活設計に入れておく。",
        tags: ["neutral"],
      },
      {
        id: "grant",
        label: "給付型に申し込む",
        effects: [
          {
            type: "chance",
            probability: 0.35,
            success: [
              { type: "cash", amount: man(150) },
              { type: "happiness", amount: 3 },
            ],
            failure: [{ type: "happiness", amount: -1 }],
          },
        ],
        lesson:
          "給付型は返さなくてよいが、家計や成績などの条件がある。条件を調べて、早めに申し込むことが大事。",
        tags: ["prudent"],
      },
      {
        id: "work-more",
        label: "借りずに、アルバイトを増やす",
        effects: [
          { type: "cash", amount: man(120) },
          { type: "happiness", amount: -5 },
        ],
        lesson:
          "借金はしないが、時間と体力を使う。学業との両立や、収入が増えると税金や社会保険料がかかる場合があることにも注意。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "first-salary",
    square: "bonus",
    topic: "household",
    title: "はじめての給料",
    scene: "first-salary",
    text: "初めての給料が振り込まれた。額面より手取りが少ないのは、税金と社会保険料が引かれているから。",
    stages: ["start", "twenties"],
    weight: 4,
    once: true,
    condition: salaried,
    choices: [
      {
        id: "pay-yourself-first",
        label: "給料日に毎月2万円を先に積み立てる設定をする",
        effects: [
          { type: "monthlyInvestAtLeast", amount: man(2) },
          { type: "flag", flag: "pay-yourself-first" },
        ],
        lesson:
          "残ったら貯めるのではなく、先に取り分けてから残りで暮らす「先取り」は、意志の力に頼らずにお金を残せる方法。",
        tags: ["prudent"],
      },
      {
        id: "gift",
        label: "家族にプレゼントを贈る",
        effects: [
          { type: "cash", amount: -man(3) },
          { type: "happiness", amount: 4 },
        ],
        lesson:
          "お金は増やすだけでなく、気持ちを伝えるためにも使える。使い道を自分で決めることが大切。",
        tags: ["neutral"],
      },
      {
        id: "spend-all",
        label: "自分へのご褒美で全部使う",
        effects: [
          { type: "cash", amount: -man(15) },
          { type: "happiness", amount: 3 },
        ],
        lesson: "楽しみに使うのも大事。ただ、毎月これが続くと、急な出費に備えるお金が残らない。",
        tags: ["risky"],
      },
    ],
  },
  {
    id: "nisa-intro",
    square: "market",
    topic: "grow",
    title: "NISAってなに？",
    scene: "nisa-intro",
    text: "先輩が「投資するならNISA口座を使うといい」と教えてくれた。",
    stages: ["start", "twenties", "thirties", "middle"],
    weight: 5,
    once: true,
    condition: (p) => p.age >= 18 && !p.plan.useNisa,
    choices: [
      {
        id: "open",
        label: "NISA口座を開く",
        effects: [
          { type: "plan", plan: { useNisa: true } },
          { type: "flag", flag: "nisa-open" },
        ],
        lesson:
          "NISAで買った商品の値上がり益や分配金には税金がかからない。課税口座だと利益に約20%（20.315%）の税がかかる。年間の投資枠はつみたて投資枠120万円・成長投資枠240万円。",
        tags: ["prudent"],
      },
      {
        id: "later",
        label: "よくわからないので、まだやらない",
        effects: [],
        lesson:
          "わからないまま始めないのは大切な判断。ただ、仕組みを調べずに放っておくと、使える制度を逃すこともある。",
        tags: ["neutral"],
      },
    ],
  },

  // ───────── 20代 ─────────
  {
    id: "sudden-move",
    square: "expense",
    topic: "prepare",
    title: "急な引っ越し",
    scene: "sudden-move",
    text: "大家さんの都合で引っ越すことに。敷金・礼金や引っ越し代で30万円かかる。",
    stages: ["twenties", "thirties"],
    weight: 3,
    choices: [
      {
        id: "pay-cash",
        label: "貯金から払う",
        effects: [{ type: "cash", amount: -man(30) }],
        lesson:
          "急な出費に備えて、生活費の3〜6か月分ほどを預金で持っておくと、借金をせずに乗り切れる（生活防衛資金）。",
        tags: ["prudent"],
      },
      {
        id: "revolving",
        label: "カードのリボ払いで払う",
        effects: [
          {
            type: "loan",
            loan: {
              kind: "revolving",
              balance: man(30),
              rateType: "fixed",
              rate: 0.15,
              yearsLeft: 0,
              fixedPayment: man(6),
            },
          },
          { type: "cash", amount: -man(30) },
        ],
        lesson:
          "手元のお金は減らないが、年15%前後の手数料がかかる。急な出費のたびに借りると、借金が積み重なる。",
        tags: ["risky"],
      },
    ],
  },
  {
    id: "subscriptions",
    square: "expense",
    topic: "spend",
    title: "サブスクが増えすぎた",
    scene: "subscriptions",
    text: "動画・音楽・ゲーム・アプリ…。気づけば毎月の固定費が1万円を超えていた。",
    stages: ["start", "twenties", "thirties"],
    weight: 3,
    choices: [
      {
        id: "review",
        label: "使っていないものを解約する",
        effects: [
          { type: "cash", amount: man(6) },
          { type: "happiness", amount: -1 },
        ],
        lesson:
          "毎月かかる固定費は、一度見直すとその効果がずっと続く。月5,000円の節約は、1年で6万円、10年で60万円になる。",
        tags: ["prudent"],
      },
      {
        id: "keep",
        label: "全部そのまま",
        effects: [
          { type: "cash", amount: -man(12) },
          { type: "happiness", amount: 1 },
        ],
        lesson:
          "小さな金額でも、毎月続くと大きくなる。支出は「毎月かかるもの」から見直すと効果が大きい。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "car",
    square: "life",
    topic: "borrow",
    title: "車が欲しい",
    scene: "car",
    text: "通勤や休日のために車があると便利。どうする？",
    stages: ["twenties", "thirties"],
    weight: 2,
    once: true,
    condition: employed,
    choices: [
      {
        id: "new-loan",
        label: "新車を5年ローンで買う（250万円）",
        effects: [
          {
            type: "loan",
            loan: { kind: "car", balance: man(250), rateType: "fixed", rate: 0.03, yearsLeft: 5 },
          },
          { type: "cash", amount: -man(250) },
          { type: "flag", flag: "has-car" },
          { type: "happiness", amount: 5 },
        ],
        lesson:
          "ローンなら今すぐ乗れるが、利息の分だけ高くつく。車は保険・税金・駐車場代などの維持費も毎年かかる。",
        tags: ["risky"],
      },
      {
        id: "used-cash",
        label: "中古車を現金で買う（80万円）",
        effects: [
          { type: "cash", amount: -man(80) },
          { type: "flag", flag: "has-car" },
          { type: "happiness", amount: 3 },
        ],
        lesson: "手元のお金で買えば利息はかからない。必要な機能と予算から選ぶのが基本。",
        tags: ["prudent"],
      },
      {
        id: "car-share",
        label: "カーシェアで済ませる",
        effects: [{ type: "cash", amount: -man(5) }],
        lesson:
          "使う回数が少ないなら、持たずに借りる選択もある。持つかどうかは、使う頻度と総額で比べる。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "job-offer",
    square: "career",
    topic: "career",
    title: "転職のオファー",
    scene: "job-offer",
    text: "別の会社から「年収を上げるので来ないか」と声がかかった。",
    stages: ["twenties", "thirties"],
    weight: 3,
    condition: salaried,
    choices: [
      {
        id: "move",
        label: "転職する",
        effects: [
          {
            type: "chance",
            probability: 0.6,
            // 経験を積んでいるほど、良い条件で迎えられやすい
            odds: { perLevel: 0.07, news: { boom: 0.05, crisis: -0.15 } },
            success: [
              { type: "salary", ratio: 1.15 },
              { type: "happiness", amount: 3 },
            ],
            failure: [
              { type: "salary", ratio: 0.95 },
              { type: "happiness", amount: -4 },
            ],
          },
        ],
        lesson:
          "収入を増やすことは、節約や投資と並ぶ大きな手段。経験や実績があるほど良い条件で移りやすい。職場が合うかどうかは入ってみないとわからない面もある。",
        tags: ["risky"],
      },
      {
        id: "skill-up",
        label: "今の会社で資格を取って昇給を目指す",
        effects: [
          { type: "cash", amount: -man(10) },
          { type: "exp", amount: 20 },
        ],
        lesson:
          "学びにお金を使う「自己投資」は、将来の収入を増やす投資の1つ。経験値がたまり、レベルアップが早くなる。",
        tags: ["prudent"],
      },
      {
        id: "stay",
        label: "今の会社に残る",
        effects: [{ type: "happiness", amount: 1 }],
        lesson:
          "慣れた環境で働き続けることにも価値がある。収入だけでなく、働きやすさも含めて考える。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "side-job",
    square: "career",
    topic: "career",
    title: "副業をはじめる？",
    scene: "side-job",
    text: "週末にできる副業の話を聞いた。年30万円ほど稼げそうだ。",
    stages: WORKING,
    weight: 2,
    condition: employed,
    choices: [
      {
        id: "start",
        label: "はじめる",
        effects: [
          { type: "cash", amount: man(30) },
          { type: "happiness", amount: -2 },
        ],
        lesson:
          "会社員でも、副業などの所得が年20万円を超えると、原則として確定申告が必要になる。会社の副業ルールも確認しておく。",
        tags: ["prudent"],
      },
      {
        id: "rest",
        label: "休日は休む",
        effects: [{ type: "happiness", amount: 2 }],
        lesson: "体と心を休めることも、長く働き続けるための大事な備え。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "bonus",
    square: "bonus",
    topic: "household",
    title: "ボーナスが出た",
    scene: "bonus",
    text: "会社の業績がよく、ボーナスが多めに出た。",
    stages: WORKING,
    weight: 4,
    condition: salaried,
    choices: [
      {
        id: "invest",
        label: "半分を投資に回す",
        effects: [
          { type: "cashRatioOfGross", ratio: 0.08 },
          { type: "invest", asset: "worldIndex", ratioOfCash: 0.2 },
        ],
        lesson:
          "臨時収入は、生活水準を上げずに将来へ回しやすいお金。使う分と残す分を先に決めておくと迷わない。",
        tags: ["prudent"],
      },
      {
        id: "deposit",
        label: "定期預金に入れる",
        effects: [
          { type: "cashRatioOfGross", ratio: 0.08 },
          { type: "toDeposit", ratioOfCash: 0.2 },
        ],
        lesson:
          "預金は元本が減らない安心がある。銀行が破綻しても、1つの銀行につき1人1,000万円までの元本とその利息は預金保険で守られる。",
        tags: ["neutral"],
      },
      {
        id: "treat",
        label: "旅行に使う",
        effects: [
          { type: "cashRatioOfGross", ratio: 0.08 },
          { type: "cash", amount: -man(30) },
          { type: "happiness", amount: 5 },
        ],
        lesson:
          "思い出に使うお金は、人生を豊かにする。計画の中で楽しむ分を決めておけば、罪悪感なく使える。",
        tags: ["neutral"],
      },
    ],
  },

  // ───────── マーケット（全年代） ─────────
  {
    id: "market-crash",
    square: "market",
    topic: "grow",
    title: "株価が急落！",
    scene: "market-crash",
    text: "ニュースは「株価が大きく下落」の話題ばかり。持っている投資信託も大きく値下がりしている。",
    stages: ["twenties", "thirties", "middle", "senior"],
    weight: 6,
    condition: (p, ctx) =>
      hasInvestments(p) && (ctx.news?.regime === "crisis" || ctx.news?.regime === "recession"),
    choices: [
      {
        id: "sell",
        label: "これ以上減る前に全部売る",
        effects: [
          {
            type: "sellRatio",
            assets: ["worldIndex", "domesticIndex", "growthStock"],
            ratio: 1,
          },
          { type: "happiness", amount: 1 },
        ],
        lesson:
          "下がったところで売ると、その損が確定する。過去には大きな下落のあとに回復した例が多いが、いつ回復するかは誰にもわからない。",
        tags: ["panic"],
      },
      {
        id: "hold",
        label: "何もせず持ち続ける",
        effects: [{ type: "happiness", amount: -2 }],
        lesson:
          "長く持つ前提なら、一時的な下落は想定のうち。ただし、近いうちに使う予定のお金を値動きのある商品に入れておくと、こうした時に困る。",
        tags: ["prudent"],
      },
      {
        id: "buy-more",
        label: "積立は続け、余裕資金で少し買い増す",
        effects: [
          { type: "invest", asset: "worldIndex", ratioOfCash: 0.15 },
          { type: "happiness", amount: -1 },
        ],
        lesson:
          "毎月同じ金額を買う積立は、安い時に多く、高い時に少なく買うことになる（ドル・コスト平均法）。生活防衛資金には手をつけないのが前提。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "market-boom",
    square: "market",
    topic: "grow",
    title: "みんな株で儲けているらしい",
    scene: "market-boom",
    text: "株価が上がり続け、SNSでは「〇〇株で資産2倍」の投稿があふれている。",
    stages: ["twenties", "thirties", "middle"],
    weight: 5,
    condition: (_p, ctx) => ctx.news?.regime === "boom",
    choices: [
      {
        id: "all-in",
        label: "話題の成長株にお金をつぎ込む",
        effects: [{ type: "invest", asset: "growthStock", ratioOfCash: 0.6 }],
        lesson:
          "1社に集中すると、当たれば大きいが外れた時の損も大きい。みんなが買っている時は、すでに値段が高くなっていることも多い。",
        tags: ["risky"],
      },
      {
        id: "keep-plan",
        label: "いつもどおりの積立を続ける",
        effects: [],
        lesson:
          "相場の雰囲気で計画を変えないことは、長期投資でいちばん難しく、いちばん大切なことの1つ。",
        tags: ["prudent"],
      },
      {
        id: "take-profit",
        label: "利益が出た分の一部を預金に移す",
        effects: [
          { type: "sellRatio", assets: ["worldIndex", "domesticIndex", "growthStock"], ratio: 0.2 },
          { type: "toDeposit", ratioOfCash: 0.3 },
        ],
        lesson:
          "目標の配分から株が増えすぎたら一部を売って戻す（リバランス）と、リスクを一定に保てる。課税口座で売ると利益に税がかかる点も忘れずに。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "rate-hike",
    square: "market",
    topic: "borrow",
    title: "金利が上がりはじめた",
    scene: "rate-hike",
    text: "日本銀行が政策金利を引き上げた。住宅ローンの変動金利も上がりそうだ。",
    stages: ["thirties", "middle"],
    weight: 5,
    condition: (p, ctx) =>
      p.loans.some((l) => l.kind === "mortgage" && l.rateType === "variable") &&
      (ctx.news?.policyRate ?? 0) >= 0.01,
    choices: [
      {
        id: "refinance",
        label: "固定金利に借り換える（手数料30万円）",
        effects: [
          { type: "refinanceToFixed", rate: 0.022, fee: man(30) },
          { type: "happiness", amount: 1 },
        ],
        lesson:
          "固定金利は完済まで金利が変わらないので、返済額が読める。そのかわり、借り換えの手数料や、変動より高めの金利を払うことになる。",
        tags: ["prudent"],
      },
      {
        id: "prepay",
        label: "手元のお金で一部を繰り上げ返済する",
        effects: [{ type: "prepayMortgage", ratioOfCash: 0.4 }],
        lesson:
          "繰り上げ返済した分は、その後の利息がかからなくなる。ただし手元のお金が減りすぎると、急な出費に困る。",
        tags: ["neutral"],
      },
      {
        id: "wait",
        label: "様子を見る",
        effects: [],
        lesson:
          "変動金利は、金利が上がれば返済額も増える。どこまで上がっても払えるかを確かめておくことが大切。",
        tags: ["neutral"],
      },
    ],
  },

  // ───────── 30代 ─────────
  {
    id: "marriage",
    square: "life",
    topic: "household",
    title: "結婚の話が出た",
    scene: "marriage",
    text: "長く付き合っているパートナーと結婚することになった。",
    stages: ["twenties", "thirties"],
    weight: 4,
    once: true,
    condition: (p) => !p.family.married && p.age >= 24 && employed(p),
    choices: [
      {
        id: "ceremony",
        label: "結婚式を挙げる（自己負担100万円）",
        effects: [
          { type: "cash", amount: -man(100) },
          { type: "happiness", amount: 8 },
          { type: "marry", spouseGross: man(320) },
        ],
        lesson:
          "結婚すると、お金の話を2人でする場面が増える。収入・支出・貯金を共有し、家計をどう分けるか最初に決めておくと、すれ違いが少ない。",
        tags: ["neutral"],
      },
      {
        id: "simple",
        label: "入籍と食事会だけにする",
        effects: [
          { type: "cash", amount: -man(20) },
          { type: "happiness", amount: 6 },
          { type: "marry", spouseGross: man(320) },
        ],
        lesson:
          "お祝いのかたちは人それぞれ。何にいくら使うかを2人で決めることが、家計管理の第一歩。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "baby",
    square: "life",
    topic: "household",
    title: "子どもが生まれた",
    scene: "baby",
    text: "家族が増えた！これから教育費の準備も考えないといけない。",
    stages: ["twenties", "thirties"],
    weight: 4,
    condition: (p) => p.family.married && p.family.childAges.length < 3,
    choices: [
      {
        id: "parental-leave",
        label: "育児休業をとる",
        effects: [
          { type: "child" },
          { type: "cash", amount: -man(30) },
          { type: "happiness", amount: 7 },
        ],
        lesson:
          "出産・子育てには、出産育児一時金や児童手当、育児休業給付などの公的な支えがある。もらえる制度を調べてから家計を考える。",
        tags: ["neutral"],
      },
      {
        id: "back-to-work",
        label: "すぐに仕事に戻る",
        effects: [{ type: "child" }, { type: "happiness", amount: 4 }],
        lesson:
          "子どもにかかるお金は、大学に入るころに一番多くなる。今のうちから少しずつ準備すると、その時に慌てずに済む。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "buy-home",
    square: "life",
    topic: "borrow",
    title: "マイホームを買う？",
    scene: "buy-home",
    text: "家族で住む家を探している。4,000万円の家が気に入った。",
    stages: ["thirties", "middle"],
    weight: 4,
    once: true,
    condition: (p) => p.housing.kind !== "own" && employed(p) && p.family.married,
    choices: [
      {
        id: "variable",
        label: "頭金400万円・変動金利・35年ローンで買う",
        available: (p, ctx) => p.cash >= man(400) * ctx.market.priceIndex,
        effects: [
          {
            type: "buyHome",
            price: man(4000),
            downPayment: man(400),
            rateType: "variable",
            rate: 0.006,
            years: 35,
          },
          { type: "happiness", amount: 6 },
        ],
        lesson:
          "変動金利は今の金利が低いぶん返済額が少ないが、金利が上がると返済額も増える。家は資産になるが、すぐに現金にはしにくい。",
        tags: ["risky"],
      },
      {
        id: "fixed",
        label: "頭金400万円・固定金利・35年ローンで買う",
        available: (p, ctx) => p.cash >= man(400) * ctx.market.priceIndex,
        effects: [
          {
            type: "buyHome",
            price: man(4000),
            downPayment: man(400),
            rateType: "fixed",
            rate: 0.019,
            years: 35,
          },
          { type: "happiness", amount: 6 },
        ],
        lesson:
          "固定金利は完済まで返済額が変わらない安心がある。そのぶん最初の金利は変動より高い。どちらが得かは、将来の金利しだい。",
        tags: ["prudent"],
      },
      {
        id: "rent",
        label: "賃貸のままにする",
        effects: [],
        lesson:
          "賃貸は家賃を払い続けるが、住み替えやすく、修繕費や固定資産税はかからない。買うか借りるかに絶対の正解はない。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "insurance-sales",
    square: "risk",
    topic: "prepare",
    title: "保険をすすめられた",
    scene: "insurance-sales",
    text: "職場に来た保険の営業さんに「将来が心配ならこれ全部」と月3万円のプランをすすめられた。",
    stages: ["twenties", "thirties", "middle"],
    weight: 3,
    once: true,
    choices: [
      {
        id: "minimum",
        label: "公的保障を調べて、足りない分だけ入る",
        effects: [
          { type: "insurance", key: "medical", value: true },
          { type: "insurance", key: "life", value: true },
        ],
        lesson:
          "公的医療保険には、1か月の医療費の自己負担に上限がある「高額療養費制度」がある。保険は「起きたら家計が困ること」に絞って入るのが基本。",
        tags: ["prudent"],
      },
      {
        id: "all",
        label: "すすめられたとおり全部入る",
        effects: [
          { type: "insurance", key: "medical", value: true },
          { type: "insurance", key: "life", value: true },
          { type: "insurance", key: "heavy", value: true },
          { type: "happiness", amount: 2 },
        ],
        lesson: "安心は得られるが、保険料は毎月ずっとかかる。月3万円なら30年で1,000万円を超える。",
        tags: ["risky"],
      },
      {
        id: "none",
        label: "何も入らない",
        effects: [],
        lesson: "保険料はかからないが、病気や事故の時は貯金と公的保障だけで乗り切ることになる。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "education-fund",
    square: "life",
    topic: "household",
    title: "教育費の準備",
    scene: "education-fund",
    text: "子どもの進学に向けて、いくら必要か家族で話し合った。",
    stages: ["thirties", "middle"],
    weight: 3,
    once: true,
    condition: (p) => p.family.childAges.some((a) => a < 12),
    choices: [
      {
        id: "plan",
        label: "毎月3万円の積立を始める",
        effects: [{ type: "monthlyInvestAtLeast", amount: man(3) }],
        lesson:
          "使う時期が決まっているお金は、時期から逆算して準備する。使う直前に大きく値下がりすると困るので、近づいたら値動きの小さいものに移しておく。",
        tags: ["prudent"],
      },
      {
        id: "later",
        label: "その時になったら考える",
        effects: [],
        lesson:
          "大学の費用は年間100万円を超えることも多い。準備が遅れると、奨学金や教育ローンに頼ることになりやすい。",
        tags: ["neutral"],
      },
    ],
  },

  // ───────── 40〜50代 ─────────
  {
    id: "rebalance",
    square: "market",
    topic: "grow",
    title: "資産配分を見直す",
    scene: "rebalance",
    text: "老後まであと20年。資産の中身を見直す時期かもしれない。",
    stages: ["middle"],
    weight: 3,
    once: true,
    condition: hasInvestments,
    choices: [
      {
        id: "add-bonds",
        label: "これからの積立を株6：債券4にする",
        effects: [
          {
            type: "allocation",
            allocation: { bond: 0.4, worldIndex: 0.6, domesticIndex: 0, growthStock: 0 },
          },
        ],
        lesson:
          "使う時期が近づくほど、大きな下落から回復を待つ時間が短くなる。年齢や目的に合わせて、値動きの小さい資産の割合を増やす考え方がある。",
        tags: ["prudent"],
      },
      {
        id: "keep",
        label: "今のままでいく",
        effects: [],
        lesson:
          "長く使い続ける資金なら、株の割合を保つ考え方もある。大事なのは、下落した時に耐えられる配分かどうか。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "promotion",
    square: "career",
    topic: "career",
    title: "管理職への昇進",
    scene: "promotion",
    text: "課長に昇進しないかと打診された。責任は重くなる。",
    stages: ["thirties", "middle"],
    weight: 3,
    once: true,
    condition: salaried,
    choices: [
      {
        id: "accept",
        label: "引き受ける",
        effects: [
          { type: "salary", ratio: 1.12 },
          { type: "happiness", amount: -2 },
        ],
        lesson:
          "収入が増えると、税金や社会保険料も増える。額面の増え方ほど手取りは増えないことを知っておく。",
        tags: ["prudent"],
      },
      {
        id: "decline",
        label: "今の仕事を続ける",
        effects: [{ type: "happiness", amount: 2 }],
        lesson: "お金と時間・心のゆとりのバランスは人それぞれ。自分が大事にしたいものから選ぶ。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "early-retirement",
    square: "career",
    topic: "career",
    title: "早期退職の募集",
    scene: "early-retirement",
    text: "業績が悪化し、会社が早期退職者を募集している。応募すると退職金が上乗せされる。",
    stages: ["middle"],
    weight: 4,
    once: true,
    condition: (p, ctx) =>
      salaried(p) && (ctx.news?.regime === "recession" || ctx.news?.regime === "crisis"),
    choices: [
      {
        id: "apply",
        label: "応募して、別の会社で働く",
        effects: [
          { type: "cashRatioOfGross", ratio: 1.5 },
          { type: "salary", ratio: 0.8 },
          { type: "happiness", amount: -1 },
        ],
        lesson:
          "まとまったお金が入っても、その後の収入が下がれば生涯の収入は減ることがある。一時金は「何年分の収入減を埋めるか」で考える。",
        tags: ["neutral"],
      },
      {
        id: "stay",
        label: "会社に残る",
        effects: [
          {
            type: "chance",
            probability: 0.7,
            success: [],
            failure: [
              { type: "salary", ratio: 0.9 },
              { type: "happiness", amount: -3 },
            ],
          },
        ],
        lesson:
          "残っても、給与の見直しや異動が起きることがある。収入源が1つだけだと、こうした変化の影響を大きく受ける。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "parent-care",
    square: "expense",
    topic: "prepare",
    title: "親の介護",
    scene: "parent-care",
    text: "親が体調を崩し、手助けが必要になった。",
    stages: ["middle"],
    weight: 3,
    once: true,
    choices: [
      {
        id: "services",
        label: "地域包括支援センターに相談し、介護サービスを使う",
        effects: [
          { type: "cash", amount: -man(80) },
          { type: "happiness", amount: -1 },
        ],
        lesson:
          "介護の相談は、市区町村の地域包括支援センターが窓口になる。介護保険のサービスを使うと、自己負担を抑えながら仕事と両立しやすい。",
        tags: ["prudent"],
      },
      {
        id: "reduce-work",
        label: "仕事を減らして自分で介護する",
        effects: [
          { type: "salary", ratio: 0.8 },
          { type: "happiness", amount: -3 },
        ],
        lesson:
          "仕事を辞めたり減らしたりすると、収入だけでなく将来の年金も減る。介護休業などの制度を先に調べる。",
        tags: ["neutral"],
      },
    ],
  },

  // ───────── 60代〜 ─────────
  {
    id: "after-sixty",
    square: "career",
    topic: "career",
    title: "60歳からの働き方",
    scene: "after-sixty",
    text: "60歳になった。会社から再雇用の案内が来ている。",
    stages: ["senior"],
    weight: 6,
    once: true,
    condition: salaried,
    choices: [
      {
        id: "rehire",
        label: "再雇用で65歳まで働く（年収は下がる）",
        effects: [
          { type: "salary", ratio: 0.6 },
          { type: "flag", flag: "rehired" },
        ],
        lesson:
          "働く期間が延びると、資産を取り崩し始める時期を遅らせられる。年金は受け取りを遅らせると増え、1か月遅らせるごとに0.7%、75歳まで遅らせると最大84%増える。",
        tags: ["prudent"],
      },
      {
        id: "retire",
        label: "ここで仕事をやめる",
        effects: [{ type: "retire" }, { type: "happiness", amount: 4 }],
        lesson:
          "年金は原則65歳から。60歳から早く受け取ることもでき、1か月早めるごとに0.4%減って一生続く。受け取りを始める年齢は計画の画面で選べる。それまでの生活費は貯金や退職金などでまかなう。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "drawdown",
    square: "market",
    topic: "grow",
    title: "資産をどう取り崩す？",
    scene: "drawdown",
    text: "これからの生活費を考え、これまで積み立てた資産をどう使うか決める。",
    stages: ["senior"],
    weight: 4,
    once: true,
    condition: (p) => p.age >= 62 && hasInvestments(p),
    choices: [
      {
        id: "steady",
        label: "毎年少しずつ（資産の4%ほど）取り崩す",
        effects: [{ type: "flag", flag: "drawdown-steady" }],
        lesson:
          "残りを運用しながら少しずつ使うと、資産が長持ちしやすい。ただし、取り崩し中に大きく下落すると減り方が早まるので、数年分は預金で持っておく。",
        tags: ["prudent"],
      },
      {
        id: "dream",
        label: "夢だった世界一周旅行に使う（500万円）",
        effects: [
          { type: "cash", amount: -man(500) },
          { type: "happiness", amount: 10 },
        ],
        lesson:
          "お金は使うために貯めるもの。ただし、何歳まで生きても困らないかを確かめてから使うと安心。",
        tags: ["neutral"],
      },
      {
        id: "never",
        label: "減らないように、できるだけ使わない",
        effects: [{ type: "happiness", amount: -2 }],
        lesson:
          "資産を守ることはできるが、使わずに終わる可能性もある。使う計画を立てることも資産運用の一部。",
        tags: ["neutral"],
      },
    ],
  },

  // ───────── もしも（全年代） ─────────
  {
    id: "illness",
    square: "risk",
    topic: "prepare",
    title: "病気で入院",
    scene: "illness",
    text: "急な病気で2週間入院することになった。",
    stages: ALL,
    weight: 3,
    choices: [
      {
        id: "rest",
        label: "しっかり治療に専念する",
        effects: [
          { type: "insuredLoss", cost: man(30), insurance: "medical", coverage: 0.7 },
          { type: "happiness", amount: -3 },
        ],
        lesson:
          "高額療養費制度があるので、医療費の自己負担は月ごとに上限がある。差額ベッド代や食事代、仕事を休んだ分の収入減は、貯金や保険で備える。",
        tags: ["prudent"],
      },
      {
        id: "work",
        label: "無理して仕事を続けながら通院する",
        effects: [
          { type: "insuredLoss", cost: man(15), insurance: "medical", coverage: 0.7 },
          {
            type: "chance",
            probability: 0.3,
            success: [{ type: "insuredLoss", cost: man(50), insurance: "medical", coverage: 0.7 }],
            failure: [],
          },
          { type: "happiness", amount: -6 },
        ],
        lesson: "無理をすると、治療が長引いてかえって費用がかかることもある。健康は一番の資産。",
        tags: ["risky"],
      },
    ],
  },
  {
    id: "typhoon",
    square: "risk",
    topic: "prepare",
    title: "台風で家が壊れた",
    scene: "typhoon",
    text: "大型の台風で屋根と窓が壊れてしまった。修理には200万円かかる。",
    stages: ["thirties", "middle", "senior"],
    weight: 3,
    condition: (p) => p.housing.kind === "own",
    choices: [
      {
        id: "repair",
        label: "すぐに修理する",
        effects: [{ type: "insuredLoss", cost: man(200), insurance: "fire", coverage: 0.9 }],
        lesson:
          "火災保険は火事だけでなく、契約内容によって台風などの風災も補償する。地震による被害は地震保険でないと補償されない。",
        tags: ["prudent"],
      },
      {
        id: "partial",
        label: "最低限だけ直す",
        effects: [
          { type: "insuredLoss", cost: man(80), insurance: "fire", coverage: 0.9 },
          { type: "happiness", amount: -4 },
        ],
        lesson: "家は修理を先延ばしすると傷みが広がりやすい。持ち家には修繕のための積立も必要。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "phone-broke",
    square: "expense",
    topic: "spend",
    title: "スマホが壊れた",
    scene: "phone-broke",
    text: "スマホの画面が割れてしまった。",
    stages: ALL,
    weight: 3,
    choices: [
      {
        id: "latest",
        label: "最新機種を24回の分割で買う",
        effects: [
          { type: "cash", amount: -man(20) },
          { type: "happiness", amount: 3 },
        ],
        lesson:
          "分割払いも借金の一種。支払いを滞納すると信用情報に記録され、将来ローンやカードが使いにくくなることがある。",
        tags: ["risky"],
      },
      {
        id: "repair",
        label: "修理して使い続ける",
        effects: [{ type: "cash", amount: -man(3) }],
        lesson: "まだ使える物を直して長く使うのも、立派な家計の工夫。",
        tags: ["prudent"],
      },
    ],
  },

  // ───────── もうけ話（全年代） ─────────
  {
    id: "sns-investment",
    square: "trap",
    topic: "fraud",
    title: "SNSの投資の誘い",
    scene: "sns-investment",
    text: "SNSで知り合った人から「毎月10%の配当が確実にもらえる投資がある」とメッセージが来た。",
    stages: ALL,
    weight: 4,
    choices: [
      {
        id: "refuse",
        label: "断ってブロックする",
        effects: [],
        lesson:
          "「確実に」「元本保証で高利回り」は詐欺の典型的な言葉。リスクのない高いリターンは存在しない。",
        tags: ["prudent"],
      },
      {
        id: "try",
        label: "少しだけ試してみる（50万円）",
        effects: [
          { type: "lose", amount: man(50), scam: true },
          { type: "happiness", amount: -6 },
        ],
        lesson:
          "最初は配当が振り込まれて信用させ、追加の入金をさせてから連絡が取れなくなる手口が多い。送ったお金はまず戻らない。",
        tags: ["scam"],
      },
      {
        id: "consult",
        label: "消費者ホットライン（188）に相談する",
        effects: [{ type: "happiness", amount: 1 }],
        lesson:
          "おかしいと思ったら、消費者ホットライン「188（いやや）」で近くの消費生活センターに相談できる。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "romance-crypto",
    square: "trap",
    topic: "fraud",
    title: "親しくなった人からの誘い",
    scene: "romance-crypto",
    text: "マッチングアプリで仲良くなった人に「一緒に将来のために暗号資産で増やそう」と誘われた。",
    stages: ["start", "twenties", "thirties", "middle"],
    weight: 3,
    choices: [
      {
        id: "send",
        label: "言われたサイトに100万円を送る",
        effects: [
          { type: "lose", amount: man(100), scam: true },
          { type: "happiness", amount: -10 },
        ],
        lesson:
          "恋愛感情や信頼を利用して投資させる「ロマンス詐欺」が増えている。会ったことのない人からの投資の誘いには乗らない。",
        tags: ["scam"],
      },
      {
        id: "family",
        label: "家族や友人に相談する",
        effects: [],
        lesson: "第三者に話すと、冷静に判断しやすくなる。一人で抱え込まないことが一番の防御。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "multi-level",
    square: "trap",
    topic: "fraud",
    title: "友人からのもうけ話",
    scene: "multi-level",
    text: "久しぶりに会った友人から「会員を紹介すると報酬が入るビジネス」に誘われた。入会金は30万円。",
    stages: ["start", "twenties", "thirties"],
    weight: 3,
    choices: [
      {
        id: "join",
        label: "入会する",
        effects: [
          { type: "lose", amount: man(30), scam: true },
          {
            type: "chance",
            probability: 0.1,
            success: [{ type: "cash", amount: man(10) }],
            failure: [{ type: "happiness", amount: -6 }],
          },
        ],
        lesson:
          "人を勧誘すると報酬が入る仕組み（連鎖販売取引）は、トラブルが多い。契約書を受け取ってから20日間はクーリング・オフができる。",
        tags: ["scam"],
      },
      {
        id: "decline",
        label: "はっきり断る",
        effects: [{ type: "happiness", amount: -1 }],
        lesson:
          "友人関係を理由に断りにくいのが、この手口の特徴。その場で決めず、きっぱり断ってよい。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "phishing",
    square: "trap",
    topic: "fraud",
    title: "銀行からのSMS？",
    scene: "phishing",
    text: "「お客様の口座が凍結されます。こちらから確認してください」というSMSが届いた。",
    stages: ALL,
    weight: 3,
    choices: [
      {
        id: "click",
        label: "リンクを開いて、暗証番号を入力する",
        effects: [
          { type: "lose", amount: man(40), scam: true },
          { type: "happiness", amount: -6 },
        ],
        lesson:
          "銀行や公的機関を名乗ってニセのサイトに誘導する手口（フィッシング）。メッセージ内のリンクからは入力しない。",
        tags: ["scam"],
      },
      {
        id: "official",
        label: "公式アプリから自分で確認する",
        effects: [],
        lesson:
          "確認するときは、ブックマークや公式アプリなど、自分で用意した入り口から。これだけで多くの詐欺は防げる。",
        tags: ["prudent"],
      },
    ],
  },
];

/** どのマスにも何かが起きるようにするための、年代を問わない一般イベント */
export const GENERAL_EVENTS: readonly GameEvent[] = [
  {
    id: "small-windfall",
    square: "bonus",
    topic: "household",
    title: "ちょっとした臨時収入",
    scene: "small-windfall",
    text: "親戚からのお祝いで5万円をもらった。",
    stages: ALL,
    weight: 1,
    choices: [
      {
        id: "save",
        label: "貯金に回す",
        effects: [{ type: "cash", amount: man(5) }],
        lesson: "臨時収入を貯めておくと、急な出費の備えになる。",
        tags: ["prudent"],
      },
      {
        id: "spend",
        label: "欲しかった物を買う",
        effects: [{ type: "happiness", amount: 2 }],
        lesson: "うれしいお金を楽しく使うのもよい選択。使い道を自分で決められることが大事。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "trip-invite",
    square: "life",
    topic: "spend",
    title: "旅行の誘い",
    scene: "trip-invite",
    text: "友人たちから旅行に誘われた。費用は10万円ほど。",
    stages: ALL,
    weight: 1,
    choices: [
      {
        id: "go",
        label: "行く",
        effects: [
          { type: "cash", amount: -man(10) },
          { type: "happiness", amount: 4 },
        ],
        lesson: "経験にお金を使うと、満足が長く続きやすいと言われる。予算を決めて楽しむ。",
        tags: ["neutral"],
      },
      {
        id: "skip",
        label: "今回は見送る",
        effects: [{ type: "happiness", amount: -1 }],
        lesson:
          "断る勇気も家計管理の一部。次の機会のために「楽しみ用」の積立を作っておく方法もある。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "study",
    square: "career",
    topic: "career",
    title: "資格の勉強",
    scene: "study",
    text: "将来のために、資格の勉強を始めようか迷っている。教材は5万円。",
    stages: ALL,
    weight: 1,
    choices: [
      {
        id: "start",
        label: "勉強を始める",
        effects: [
          { type: "cash", amount: -man(5) },
          { type: "exp", amount: 10 },
          { type: "happiness", amount: -1 },
        ],
        lesson: "知識や技能は、だれにも奪われない資産。収入を増やす力になる。",
        tags: ["prudent"],
      },
      {
        id: "not-now",
        label: "今はやめておく",
        effects: [],
        lesson: "始める時期は自分で選べる。必要になった時に学べるよう、情報だけ集めておくのも手。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "inflation-news",
    square: "market",
    topic: "grow",
    title: "物価が上がっている",
    scene: "inflation-news",
    text: "スーパーの値段が去年より上がった。ニュースでも物価上昇が話題になっている。",
    stages: ALL,
    weight: 1,
    choices: [
      {
        id: "invest-some",
        label: "預金の一部を、毎月1万円ずつ投資に回す",
        effects: [{ type: "monthlyInvestAtLeast", amount: man(1) }],
        lesson:
          "物価が上がると、同じ金額で買える物が減る。預金だけだと金額は減らなくても、実質的な価値は目減りする。",
        tags: ["prudent"],
      },
      {
        id: "deposit-only",
        label: "預金のままにしておく",
        effects: [],
        lesson:
          "預金は値下がりしない安心がある。物価の上昇とのバランスを考えて、預金と投資の割合を決める。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "unexpected-fee",
    square: "expense",
    topic: "spend",
    title: "うっかり出費",
    scene: "unexpected-fee",
    text: "冠婚葬祭が重なり、急に5万円が必要になった。",
    stages: ALL,
    weight: 1,
    choices: [
      {
        id: "pay",
        label: "手元のお金で払う",
        effects: [{ type: "cash", amount: -man(5) }],
        lesson:
          "予定外の出費は毎年何かしら起きる。年に数万円は「予備費」として見込んでおくと慌てない。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "checkup",
    square: "risk",
    topic: "prepare",
    title: "健康診断",
    scene: "checkup",
    text: "健康診断で「少し気をつけましょう」と言われた。",
    stages: ALL,
    weight: 1,
    choices: [
      {
        id: "habits",
        label: "運動と食事を見直す",
        effects: [{ type: "happiness", amount: 2 }],
        lesson: "健康でいることは、医療費を抑え、長く働けることにもつながる。",
        tags: ["prudent"],
      },
      {
        id: "ignore",
        label: "気にしない",
        effects: [{ type: "happiness", amount: -1 }],
        lesson: "小さなサインを放っておくと、あとで大きな治療が必要になることがある。",
        tags: ["risky"],
      },
    ],
  },
  {
    id: "too-good",
    square: "trap",
    topic: "fraud",
    title: "高すぎる時給の募集",
    scene: "too-good",
    text: "「スマホで簡単、日給5万円」という募集を見つけた。",
    stages: ALL,
    weight: 1,
    choices: [
      {
        id: "ignore",
        label: "応募しない",
        effects: [],
        lesson:
          "簡単すぎて高すぎる報酬は、犯罪の手伝いや詐欺の入り口であることが多い。一度関わると抜け出しにくい。",
        tags: ["prudent"],
      },
    ],
  },
];

export const ALL_EVENTS: readonly GameEvent[] = [
  ...EVENTS,
  ...LIFE_EVENTS,
  ...WORK_EVENTS,
  ...DAILY_EVENTS,
  ...GENERAL_EVENTS,
];

export function findEvent(id: string): GameEvent | undefined {
  return ALL_EVENTS.find((e) => e.id === id);
}

/** そのプレイヤーに今起こりうるイベント */
export function eligibleEvents(
  p: PlayerState,
  square: GameEvent["square"],
  ctx: Parameters<NonNullable<GameEvent["condition"]>>[1],
  stage: Stage,
): GameEvent[] {
  return ALL_EVENTS.filter(
    (e) =>
      e.square === square &&
      e.stages.includes(stage) &&
      !(e.once && hasFlag(p, `event:${e.id}`)) &&
      (e.condition ? e.condition(p, ctx) : true),
  );
}
