import { isSalaried } from "../career";
import { man } from "../money";
import { hasFlag, hasStream, type PlayerState, type Stage } from "../player";
import type { GameEvent } from "./types";

/**
 * 人生ゲームらしい、日常や人生の節目のイベント。
 * 金額は開始時点の物価で書く。解説は「なぜそうなるか」を短く書く。
 */

const ALL: readonly Stage[] = ["start", "twenties", "thirties", "middle", "senior"];
const YOUNG: readonly Stage[] = ["start", "twenties", "thirties"];
const WORKING: readonly Stage[] = ["twenties", "thirties", "middle"];

const employed = (p: PlayerState): boolean => p.career.status === "employed";
/** 会社員・公務員として雇われている（自営業は含まない） */
const salaried = isSalaried;
const student = (p: PlayerState): boolean => p.career.status === "student";
const hasChildAged = (p: PlayerState, min: number, max: number): boolean =>
  p.family.childAges.some((a) => a >= min && a <= max);
/** ブームの後は高値づかみになりやすく、冷え込んだ後は割安なことが多い */
const CRYPTO_ODDS = { news: { boom: -0.08, recession: 0.06, crisis: 0.1 } } as const;
const holds = (p: PlayerState, asset: "growthStock"): boolean =>
  p.portfolio.positions.growth[asset].value + p.portfolio.positions.taxable[asset].value > 0;

export const LIFE_EVENTS: readonly GameEvent[] = [
  // ───────── 若いころ ─────────
  {
    id: "graduation-trip",
    square: "life",
    topic: "spend",
    title: "卒業旅行",
    scene: "graduation-trip",
    text: "友だちと卒業旅行の計画。行き先で費用が大きく変わる。",
    stages: ["start"],
    weight: 3,
    once: true,
    choices: [
      {
        id: "abroad",
        label: "海外へ（25万円）",
        effects: [
          { type: "cash", amount: -man(25) },
          { type: "happiness", amount: 6 },
        ],
        lesson:
          "若いころの経験は一生の思い出になる。行くと決めたら、いつまでにいくら貯めるかを逆算する。",
        tags: ["neutral"],
      },
      {
        id: "domestic",
        label: "国内の温泉へ（8万円）",
        effects: [
          { type: "cash", amount: -man(8) },
          { type: "happiness", amount: 4 },
        ],
        lesson: "満足度は金額だけで決まらない。予算の中で楽しみ方を工夫するのも家計管理の力。",
        tags: ["prudent"],
      },
      {
        id: "skip",
        label: "行かずに貯金する",
        effects: [{ type: "happiness", amount: -2 }],
        lesson:
          "貯金は増えるが、その時にしかできない経験もある。お金と経験のバランスは自分で決める。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "study-abroad",
    square: "life",
    topic: "career",
    title: "留学のチャンス",
    scene: "study-abroad",
    text: "大学の交換留学の募集がある。語学と視野が広がりそうだ。",
    stages: ["start"],
    weight: 3,
    once: true,
    condition: student,
    choices: [
      {
        id: "one-year",
        label: "1年間留学する（200万円）",
        effects: [
          { type: "cash", amount: -man(200) },
          { type: "salary", ratio: 1.06 },
          { type: "flag", flag: "global" },
          { type: "happiness", amount: 5 },
        ],
        lesson:
          "学びへの大きな支出は、将来の収入や選べる仕事を増やす「自己投資」になりうる。奨学金や支援制度も調べる。",
        tags: ["risky"],
      },
      {
        id: "short",
        label: "夏休みの短期留学（40万円）",
        effects: [
          { type: "cash", amount: -man(40) },
          { type: "salary", ratio: 1.02 },
          { type: "happiness", amount: 3 },
        ],
        lesson: "小さく試してから大きく決める方法もある。",
        tags: ["prudent"],
      },
      {
        id: "stay",
        label: "国内で勉強を続ける",
        effects: [],
        lesson: "留学しなくても、学ぶ方法はたくさんある。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "drivers-license",
    square: "life",
    topic: "spend",
    title: "運転免許をとる？",
    scene: "drivers-license",
    text: "まわりの友だちが次々と免許をとっている。",
    stages: ["start", "twenties"],
    weight: 2,
    once: true,
    choices: [
      {
        id: "camp",
        label: "合宿で短期間にとる（25万円）",
        effects: [
          { type: "cash", amount: -man(25) },
          { type: "flag", flag: "license" },
          { type: "happiness", amount: 2 },
        ],
        lesson: "同じ資格でも、時間とお金のかけ方は選べる。",
        tags: ["prudent"],
      },
      {
        id: "later",
        label: "必要になってからとる",
        effects: [],
        lesson: "今使わない物にお金を使わないのも、立派な判断。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "move-out",
    square: "life",
    topic: "household",
    title: "一人暮らしをはじめる？",
    scene: "move-out",
    text: "職場が少し遠い。思いきって一人暮らしをしようか迷っている。",
    stages: ["start", "twenties"],
    weight: 4,
    once: true,
    condition: (p) => employed(p) && p.housing.kind === "parents",
    choices: [
      {
        id: "move",
        label: "一人暮らしをはじめる（初期費用30万円）",
        effects: [
          { type: "moveOut" },
          { type: "cash", amount: -man(30) },
          { type: "happiness", amount: 5 },
        ],
        lesson:
          "家賃は手取りの3分の1以内が目安と言われる。敷金・礼金・家具など、最初にまとまったお金がかかる。",
        tags: ["neutral"],
      },
      {
        id: "stay",
        label: "実家で暮らしてお金を貯める",
        effects: [{ type: "happiness", amount: -1 }],
        lesson: "住居費は支出の中でも大きい。実家にいる間に貯めておくと、その後の選択肢が広がる。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "oshi",
    square: "expense",
    topic: "spend",
    title: "推しの全国ツアー",
    scene: "oshi",
    text: "推しの全国ツアーが決まった！全部の会場に行きたい…。",
    stages: YOUNG,
    weight: 3,
    choices: [
      {
        id: "all",
        label: "全公演に遠征する（20万円）",
        effects: [
          { type: "cash", amount: -man(20) },
          { type: "happiness", amount: 7 },
        ],
        lesson:
          "好きなことに使うお金は、毎日の活力になる。月の予算を決めて、その中で全力で楽しむのがコツ。",
        tags: ["risky"],
      },
      {
        id: "budget",
        label: "予算を決めて近くの公演だけ（6万円）",
        effects: [
          { type: "cash", amount: -man(6) },
          { type: "happiness", amount: 4 },
        ],
        lesson: "「楽しみ用」の積立を作っておくと、我慢せずに使える。",
        tags: ["prudent"],
      },
      {
        id: "online",
        label: "配信で楽しむ",
        effects: [
          { type: "cash", amount: -man(1) },
          { type: "happiness", amount: 1 },
        ],
        lesson: "同じ楽しみでも、方法によってお金のかかり方は大きく変わる。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "gacha",
    square: "expense",
    topic: "spend",
    title: "ゲームの限定ガチャ",
    scene: "gacha",
    text: "大好きなキャラの限定ガチャが来た。出るまで回すか…。",
    stages: YOUNG,
    weight: 2,
    choices: [
      {
        id: "until",
        label: "出るまで回す（15万円）",
        effects: [
          { type: "cash", amount: -man(15) },
          { type: "happiness", amount: 2 },
        ],
        lesson:
          "1回の金額が小さいと、合計がいくらになったか気づきにくい。課金は月の上限を先に決めておく。",
        tags: ["risky"],
      },
      {
        id: "limit",
        label: "月の上限の5,000円までにする",
        effects: [{ type: "cash", amount: -5_000 }],
        lesson: "上限を決めておけば、出なくても後悔が小さい。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "lottery",
    square: "bonus",
    topic: "grow",
    title: "年末ジャンボ宝くじ",
    scene: "lottery",
    text: "「今年こそ1等が当たるかも！」と宝くじ売り場に行列ができている。",
    stages: ALL,
    weight: 2,
    choices: [
      {
        id: "many",
        label: "夢を買う！30枚（9,000円）",
        effects: [
          {
            type: "chance",
            // 当たれば100万円。平均すると払った額の4割ほどしか戻らないように設定
            probability: 0.004,
            success: [
              { type: "cash", amount: man(100) - 9_000 },
              { type: "happiness", amount: 8 },
            ],
            failure: [{ type: "cash", amount: -9_000 }],
          },
        ],
        lesson:
          "宝くじは法律で、当せん金の合計が売上の半分以下と決まっている。買うほど、平均すると半分以上は戻ってこない。楽しみの範囲で買うもの。",
        tags: ["risky"],
      },
      {
        id: "few",
        label: "10枚だけ（3,000円）",
        effects: [
          {
            type: "chance",
            probability: 0.0013,
            success: [
              { type: "cash", amount: man(100) - 3_000 },
              { type: "happiness", amount: 8 },
            ],
            failure: [{ type: "cash", amount: -3_000 }],
          },
        ],
        lesson: "当たる確率はとても小さい。夢を楽しむ「娯楽費」として予算の中で買う。",
        tags: ["neutral"],
      },
      {
        id: "none",
        label: "買わない",
        effects: [],
        lesson: "期待値（平均するといくら戻るか）で考えると、宝くじは投資ではなく娯楽。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "lost-wallet",
    square: "expense",
    topic: "fraud",
    title: "財布をなくした",
    scene: "lost-wallet",
    text: "帰り道で財布をなくしてしまった。カードも入っている。",
    stages: ALL,
    weight: 2,
    choices: [
      {
        id: "report",
        label: "すぐにカード会社に連絡し、警察に届け出る",
        effects: [
          {
            type: "chance",
            probability: 0.6,
            success: [{ type: "happiness", amount: 2 }],
            failure: [{ type: "cash", amount: -man(3) }],
          },
        ],
        lesson:
          "カードはすぐ止めれば、不正に使われても補償される場合が多い。拾った人が届けてくれることも多い。",
        tags: ["prudent"],
      },
      {
        id: "wait",
        label: "そのうち出てくるだろうと待つ",
        effects: [
          { type: "cash", amount: -man(3) },
          {
            type: "chance",
            probability: 0.3,
            success: [{ type: "lose", amount: man(15), scam: true }],
            failure: [],
          },
        ],
        lesson: "連絡が遅れると、不正利用の補償が受けられないことがある。まず止める。",
        tags: ["risky"],
      },
    ],
  },
  {
    id: "viral-video",
    square: "bonus",
    topic: "career",
    title: "趣味の動画がバズった",
    scene: "viral-video",
    text: "何気なく投稿した動画が大反響！広告収入が入りはじめた。",
    stages: YOUNG,
    weight: 2,
    condition: (p) => !hasStream(p, "creator"),
    choices: [
      {
        id: "continue",
        label: "本気で続ける",
        effects: [
          {
            type: "chance",
            probability: 0.3,
            success: [
              { type: "stream", id: "creator", label: "動画の収入", amount: man(120), years: 8 },
              { type: "happiness", amount: 5 },
            ],
            failure: [
              { type: "stream", id: "creator", label: "動画の収入", amount: man(15), years: 3 },
              { type: "happiness", amount: -2 },
            ],
          },
        ],
        lesson:
          "副業などの所得は、会社員でも年20万円を超えると原則として確定申告が必要。人気は続くとは限らないので、本業とのバランスも考える。",
        tags: ["risky"],
      },
      {
        id: "hobby",
        label: "趣味として楽しむ",
        effects: [
          { type: "cash", amount: man(10) },
          { type: "happiness", amount: 2 },
        ],
        lesson: "思わぬ収入は、生活水準を上げずに貯めておくと安心につながる。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "crypto-boom",
    square: "market",
    topic: "grow",
    title: "暗号資産ブーム",
    scene: "crypto-boom",
    text: "「暗号資産で億り人」のニュースが話題。友だちも始めたらしい。",
    stages: ["start", "twenties", "thirties", "middle"],
    weight: 3,
    choices: [
      {
        id: "big",
        label: "貯金の6割を入れる",
        effects: [
          {
            type: "speculate",
            ratioOfCash: 0.6,
            winProbability: 0.26,
            odds: CRYPTO_ODDS,
            winMultiple: 3.2,
            loseMultiple: 0.2,
          },
        ],
        lesson:
          "暗号資産は値動きがとても大きく、裏付けとなる資産がないものも多い。ブームで話題になった後は、高値づかみになりやすい。取引するなら、金融庁・財務局に登録された交換業者を使い、なくなっても困らない額にする。",
        tags: ["risky"],
      },
      {
        id: "small",
        label: "勉強のために少額だけ",
        effects: [
          {
            type: "speculate",
            ratioOfCash: 0.05,
            winProbability: 0.26,
            odds: CRYPTO_ODDS,
            winMultiple: 3.2,
            loseMultiple: 0.2,
          },
        ],
        lesson:
          "仕組みを知るために少額で試すのは一つの方法。生活費や生活防衛資金には手をつけない。",
        tags: ["neutral"],
      },
      {
        id: "middle",
        label: "余裕資金として貯金の2割を入れる",
        effects: [
          {
            type: "speculate",
            ratioOfCash: 0.2,
            winProbability: 0.26,
            odds: CRYPTO_ODDS,
            winMultiple: 3.2,
            loseMultiple: 0.2,
          },
        ],
        lesson:
          "値動きの大きいものは、全体の一部にとどめると、外れても立て直せる。みんなが熱狂している時は高値づかみになりやすく、冷え込んでいる時の方が割安なことが多い。",
        tags: ["risky"],
      },
      {
        id: "pass",
        label: "見送る",
        effects: [],
        lesson: "よくわからないものには投資しない、というのは大事な原則。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "fx-leverage",
    square: "trap",
    topic: "grow",
    title: "FXで一攫千金？",
    scene: "fx-leverage",
    text: "「レバレッジ25倍で資金が一晩で倍に」という広告を見た。",
    stages: ["twenties", "thirties", "middle"],
    weight: 2,
    choices: [
      {
        id: "go",
        label: "貯金の3割で勝負する",
        effects: [
          {
            type: "speculate",
            ratioOfCash: 0.3,
            winProbability: 0.3,
            winMultiple: 3,
            loseMultiple: 0,
          },
        ],
        lesson:
          "レバレッジをかけると、少しの値動きで大きく増えも減りもする。国内の個人向けFXは最大25倍。損失が大きいと強制的に決済され、入れたお金がほぼなくなることもある。",
        tags: ["risky"],
      },
      {
        id: "no",
        label: "やらない",
        effects: [],
        lesson: "短期間で大きく増やす方法は、短期間で大きく失う方法でもある。",
        tags: ["prudent"],
      },
    ],
  },

  // ───────── しごと ─────────
  {
    id: "transfer",
    square: "career",
    topic: "career",
    title: "転勤の辞令",
    scene: "transfer",
    text: "会社から遠くの支店への転勤を言い渡された。",
    stages: WORKING,
    weight: 3,
    condition: salaried,
    choices: [
      {
        id: "move",
        label: "引っ越してついていく",
        effects: [
          { type: "cash", amount: -man(20) },
          { type: "salary", ratio: 1.03 },
          { type: "happiness", amount: 1 },
        ],
        lesson: "引っ越し代は会社が出してくれることも多い。新しい土地での生活費の違いも確かめる。",
        tags: ["prudent"],
      },
      {
        id: "alone",
        label: "単身赴任する（二重生活）",
        available: (p) => p.family.married,
        effects: [
          { type: "salary", ratio: 1.05 },
          {
            type: "stream",
            id: "solo-posting",
            label: "単身赴任の生活費",
            amount: -man(50),
            years: 3,
          },
          { type: "happiness", amount: -4 },
        ],
        lesson:
          "家が2つになると、家賃や光熱費、帰省の交通費が二重にかかる。手当で足りるかを計算する。",
        tags: ["neutral"],
      },
      {
        id: "quit",
        label: "断って地元で転職する",
        effects: [
          {
            type: "chance",
            probability: 0.6,
            success: [{ type: "happiness", amount: 2 }],
            failure: [
              { type: "salary", ratio: 0.9 },
              { type: "happiness", amount: -2 },
            ],
          },
        ],
        lesson: "住む場所を優先する働き方もある。収入が下がるなら、生活費も合わせて見直す。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "overseas-posting",
    square: "career",
    topic: "career",
    title: "海外赴任のチャンス",
    scene: "overseas-posting",
    text: "海外の拠点で3年間働かないかと打診された。",
    stages: ["twenties", "thirties"],
    weight: 2,
    once: true,
    condition: salaried,
    choices: [
      {
        id: "go",
        label: "挑戦する",
        effects: [
          { type: "salary", ratio: 1.15 },
          { type: "happiness", amount: 4 },
        ],
        lesson:
          "経験の幅は将来の収入の幅になる。為替や現地の物価で、暮らしの感覚が変わることも学べる。",
        tags: ["risky"],
      },
      {
        id: "decline",
        label: "国内に残る",
        effects: [],
        lesson: "家族や生活の事情で選ぶのも大事なこと。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "freelance",
    square: "career",
    topic: "career",
    title: "独立してフリーランスに？",
    scene: "freelance",
    text: "取引先から「独立するなら仕事をお願いしたい」と言われた。",
    stages: WORKING,
    weight: 2,
    once: true,
    condition: salaried,
    choices: [
      {
        id: "go",
        label: "独立する",
        effects: [
          {
            type: "chance",
            probability: 0.3,
            // 実力（レベル）と、副業で試した経験、蓄えがあるほど軌道に乗りやすい
            odds: { perLevel: 0.1, flags: { "side-work": 0.15 }, buffer: 0.1 },
            success: [
              { type: "job", jobId: "freelancer", level: "keep" },
              { type: "salary", ratio: 1.1 },
              { type: "happiness", amount: 5 },
            ],
            failure: [
              { type: "job", jobId: "freelancer", level: "half" },
              { type: "happiness", amount: -3 },
            ],
          },
        ],
        lesson:
          "会社員をやめると、健康保険は国民健康保険に、年金は国民年金に切り替わり、厚生年金がなくなる。実績と蓄えを作ってから独立すると、軌道に乗りやすい。",
        tags: ["risky"],
      },
      {
        id: "side",
        label: "会社に残り、副業として受ける",
        effects: [
          { type: "stream", id: "side-work", label: "副業の収入", amount: man(30), years: 4 },
          { type: "flag", flag: "side-work" },
          { type: "exp", amount: 10 },
          { type: "happiness", amount: -1 },
        ],
        lesson: "本業を続けながら小さく試すと、失敗しても生活が守られる。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "startup",
    square: "career",
    topic: "career",
    title: "友人と起業",
    scene: "startup",
    text: "大学の友人が会社を立ち上げる。「一緒にやろう。出資もしてほしい」と誘われた。",
    stages: ["twenties", "thirties"],
    weight: 3,
    once: true,
    condition: salaried,
    choices: [
      {
        id: "all-in",
        label: "会社を辞めて参加し、300万円出資する",
        effects: [
          { type: "cash", amount: -man(300) },
          {
            type: "chance",
            probability: 0.08,
            // 仕事の経験（レベル）と蓄えがあるほど成功しやすい。不景気の起業は厳しい
            odds: { perLevel: 0.06, buffer: 0.05, news: { boom: 0.03, crisis: -0.05 } },
            success: [
              { type: "job", jobId: "founder", level: 4 },
              { type: "cash", amount: man(1500) },
              { type: "happiness", amount: 10 },
            ],
            failure: [
              { type: "salary", ratio: 0.88 },
              { type: "happiness", amount: -4 },
            ],
          },
        ],
        lesson:
          "新しく始めた会社の多くは、大きく成功する前に終わる。成功すれば収入は桁違いになるが、出資したお金は戻らないことも多い。経験と蓄えを積んでからの挑戦ほど成功しやすい。",
        tags: ["risky"],
      },
      {
        id: "small",
        label: "会社員のまま、50万円だけ出資する",
        effects: [
          { type: "cash", amount: -man(50) },
          {
            type: "chance",
            probability: 0.12,
            odds: { news: { boom: 0.03, crisis: -0.05 } },
            success: [
              { type: "cash", amount: man(800) },
              { type: "happiness", amount: 5 },
            ],
            failure: [],
          },
        ],
        lesson: "応援する気持ちで、なくなっても困らない額だけ出すという関わり方もある。",
        tags: ["neutral"],
      },
      {
        id: "decline",
        label: "応援だけする",
        effects: [],
        lesson: "人間関係とお金は分けて考えてよい。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "startup-job",
    square: "career",
    topic: "career",
    title: "成長中の会社からの誘い",
    scene: "startup-job",
    text: "勢いのある新しい会社から「給料は少し下がるが、株を買う権利（ストックオプション）を渡す」と誘われた。",
    stages: WORKING,
    weight: 2,
    once: true,
    condition: salaried,
    choices: [
      {
        id: "join",
        label: "転職する",
        effects: [
          { type: "salary", ratio: 0.9 },
          {
            type: "chance",
            probability: 0.2,
            success: [
              { type: "cash", amount: man(2500) },
              { type: "happiness", amount: 7 },
            ],
            failure: [{ type: "happiness", amount: -1 }],
          },
        ],
        lesson:
          "ストックオプションは、会社の株価が上がった時に大きな価値になる。上場や買収がなければ価値がつかないこともある。",
        tags: ["risky"],
      },
      {
        id: "stay",
        label: "今の会社に残る",
        effects: [],
        lesson: "安定した収入も大きな価値。何を優先するかで答えは変わる。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "company-bankrupt",
    square: "career",
    topic: "prepare",
    title: "勤め先が倒産！",
    scene: "company-bankrupt",
    text: "不景気のあおりで、勤めていた会社が倒産してしまった。",
    stages: WORKING,
    weight: 3,
    once: true,
    condition: (p, ctx) =>
      salaried(p) && (ctx.news?.regime === "recession" || ctx.news?.regime === "crisis"),
    choices: [
      {
        id: "search",
        label: "失業手当を受けながら、じっくり次を探す",
        effects: [
          { type: "cashRatioOfGross", ratio: -0.15 },
          { type: "salary", ratio: 0.95 },
          { type: "happiness", amount: -3 },
        ],
        lesson:
          "雇用保険に入っていれば、次の仕事が見つかるまで基本手当（いわゆる失業手当）が受け取れる。生活防衛資金があると、焦らずに仕事を選べる。",
        tags: ["prudent"],
      },
      {
        id: "quick",
        label: "すぐに働けるところへ",
        effects: [
          { type: "salary", ratio: 0.85 },
          { type: "happiness", amount: -4 },
        ],
        lesson: "収入が途切れないのは安心だが、条件を妥協すると長く響くこともある。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "bonus-cut",
    square: "career",
    topic: "household",
    title: "ボーナスが減った",
    scene: "bonus-cut",
    text: "会社の業績が悪く、ボーナスが大きく減ってしまった。",
    stages: WORKING,
    weight: 3,
    condition: (p, ctx) => salaried(p) && ctx.news?.regime !== "boom",
    choices: [
      {
        id: "review",
        label: "固定費を見直して節約する",
        effects: [
          { type: "cashRatioOfGross", ratio: -0.03 },
          { type: "happiness", amount: -1 },
        ],
        lesson:
          "ボーナスをあてにしてローンや支出の計画を立てると、減った時に苦しくなる。毎月の給料で暮らせる計画が安心。",
        tags: ["prudent"],
      },
      {
        id: "card",
        label: "いつも通りの生活を続ける",
        effects: [{ type: "cashRatioOfGross", ratio: -0.08 }],
        lesson: "収入が減っても支出を変えないと、貯金が減っていく。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "pension-statement",
    square: "career",
    topic: "household",
    title: "ねんきん定期便が届いた",
    scene: "pension-statement",
    text: "誕生月にねんきん定期便が届いた。将来もらえる年金の見込み額が書いてある。",
    stages: WORKING,
    weight: 2,
    choices: [
      {
        id: "check",
        label: "見込み額を確かめて、老後の計画を立てる",
        effects: [
          { type: "flag", flag: "pension-checked" },
          { type: "pensionEstimate" },
          { type: "happiness", amount: 1 },
        ],
        lesson:
          "ねんきん定期便は毎年誕生月に届き、加入の記録と年金の見込み額がわかる。老後に足りない分を逆算すると、今いくら準備すればよいかが見える。",
        tags: ["prudent"],
      },
      {
        id: "skip",
        label: "まだ先のことなので見ない",
        effects: [],
        lesson: "記録に漏れがあっても、確かめないと気づけない。",
        tags: ["neutral"],
      },
    ],
  },

  // ───────── 暮らし ─────────
  {
    id: "friends-weddings",
    square: "expense",
    topic: "spend",
    title: "友だちの結婚式ラッシュ",
    scene: "friends-weddings",
    text: "今年は友だちの結婚式が4回も！ご祝儀と衣装代がかさむ。",
    stages: ["twenties", "thirties"],
    weight: 3,
    choices: [
      {
        id: "attend",
        label: "全部出席する（15万円）",
        effects: [
          { type: "cash", amount: -man(15) },
          { type: "happiness", amount: 4 },
        ],
        lesson: "人とのつながりにかかるお金（交際費）も、年間の予算に入れておくと慌てない。",
        tags: ["neutral"],
      },
      {
        id: "some",
        label: "親しい2人だけ出席し、他はお祝いを贈る（8万円）",
        effects: [
          { type: "cash", amount: -man(8) },
          { type: "happiness", amount: 2 },
        ],
        lesson: "気持ちの伝え方は1つではない。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "pet",
    square: "life",
    topic: "household",
    title: "ペットを飼う？",
    scene: "pet",
    text: "保護犬・保護猫の譲渡会に行ったら、目が合ってしまった…。",
    stages: ["twenties", "thirties", "middle"],
    weight: 3,
    once: true,
    choices: [
      {
        id: "dog",
        label: "犬を家族に迎える",
        effects: [
          { type: "cash", amount: -man(15) },
          { type: "stream", id: "pet", label: "ペットの費用", amount: -man(25), years: 14 },
          { type: "happiness", amount: 8 },
        ],
        lesson:
          "ペットは十数年にわたって、食費・病院代・トリミングなどがかかる。動物の医療費は全額自己負担なので、ペット保険や積立で備える人も多い。",
        tags: ["neutral"],
      },
      {
        id: "cat",
        label: "猫を家族に迎える",
        effects: [
          { type: "cash", amount: -man(8) },
          { type: "stream", id: "pet", label: "ペットの費用", amount: -man(15), years: 15 },
          { type: "happiness", amount: 7 },
        ],
        lesson: "迎える前に、最後まで世話できる時間とお金があるかを考える。",
        tags: ["neutral"],
      },
      {
        id: "no",
        label: "今は飼えないので見送る",
        effects: [{ type: "happiness", amount: -1 }],
        lesson: "命を預かる責任を考えて見送るのも、誠実な判断。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "gym",
    square: "life",
    topic: "spend",
    title: "ジムに入会する？",
    scene: "gym",
    text: "健康のために運動しようと思い立った。駅前のジムは月1万円。",
    stages: ["twenties", "thirties", "middle"],
    weight: 2,
    choices: [
      {
        id: "join",
        label: "入会する",
        effects: [
          { type: "stream", id: "gym", label: "ジムの会費", amount: -man(12), years: 3 },
          {
            type: "chance",
            probability: 0.5,
            success: [{ type: "happiness", amount: 5 }],
            failure: [{ type: "happiness", amount: -1 }],
          },
        ],
        lesson: "毎月の会費は、通わなくても払い続ける固定費。使っているかを定期的に見直す。",
        tags: ["neutral"],
      },
      {
        id: "run",
        label: "近所をランニングする",
        effects: [{ type: "happiness", amount: 2 }],
        lesson: "お金をかけずに同じ目的を達成できる方法も探してみる。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "fridge",
    square: "expense",
    topic: "spend",
    title: "冷蔵庫が壊れた",
    scene: "fridge",
    text: "10年使った冷蔵庫が動かなくなった。",
    stages: ["twenties", "thirties", "middle", "senior"],
    weight: 3,
    choices: [
      {
        id: "efficient",
        label: "省エネの新型を買う（25万円）",
        effects: [
          { type: "cash", amount: -man(25) },
          {
            type: "stream",
            id: "power-saving",
            label: "電気代の節約",
            amount: man(1.5),
            years: 10,
          },
          { type: "happiness", amount: 2 },
        ],
        lesson: "家電は本体の値段だけでなく、何年も払う電気代を合わせた総額で比べる。",
        tags: ["prudent"],
      },
      {
        id: "cheap",
        label: "安いものを買う（8万円）",
        effects: [{ type: "cash", amount: -man(8) }],
        lesson: "必要な機能が足りていれば、安いものを選ぶのも合理的。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "dental",
    square: "expense",
    topic: "prepare",
    title: "歯が痛い…",
    scene: "dental",
    text: "虫歯の治療が必要になった。かぶせ物の種類で費用が大きく変わる。",
    stages: ALL,
    weight: 2,
    choices: [
      {
        id: "insured",
        label: "保険がきく治療にする（3万円）",
        effects: [{ type: "cash", amount: -man(3) }],
        lesson:
          "1年間の医療費が10万円（所得が少ない人は所得の5%）を超えたら、確定申告の医療費控除で税金が戻ることがある。領収書は取っておく。",
        tags: ["prudent"],
      },
      {
        id: "premium",
        label: "見た目のよい自費のかぶせ物にする（15万円）",
        effects: [
          { type: "cash", amount: -man(15) },
          { type: "happiness", amount: 2 },
        ],
        lesson:
          "健康や見た目にお金をかけるのも価値のある使い方。保険がきくかどうかで負担は大きく変わる。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "big-sale",
    square: "expense",
    topic: "spend",
    title: "年に一度の大セール",
    scene: "big-sale",
    text: "ネット通販の大セール。「今だけ半額」の文字が並ぶ。",
    stages: ALL,
    weight: 2,
    choices: [
      {
        id: "spree",
        label: "カートに入れた物を全部買う（10万円）",
        effects: [
          { type: "cash", amount: -man(10) },
          { type: "happiness", amount: 2 },
        ],
        lesson:
          "安く買えても、いらない物なら節約ではなく出費。「セールでなくても買うか」で考える。",
        tags: ["risky"],
      },
      {
        id: "list",
        label: "前から欲しかった物だけ買う（2万円）",
        effects: [
          { type: "cash", amount: -man(2) },
          { type: "happiness", amount: 1 },
        ],
        lesson: "買う物を先に決めておくと、セールを上手に使える。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "bike-accident",
    square: "risk",
    topic: "prepare",
    title: "自転車で人にぶつかった",
    scene: "bike-accident",
    text: "急いでいて、自転車で歩行者にぶつかりけがをさせてしまった。治療費と慰謝料を払う必要がある。",
    stages: ALL,
    weight: 1,
    choices: [
      {
        id: "sincere",
        label: "誠実に謝り、きちんと賠償する",
        effects: [
          { type: "insuredLoss", cost: man(150), insurance: "liability", coverage: 1 },
          { type: "happiness", amount: -5 },
        ],
        lesson:
          "自転車でも、人にけがをさせれば高額の賠償を求められることがある。個人賠償責任保険は、火災保険や自動車保険の特約として安く入れることが多い。加入を義務づけている自治体もある。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "liability-offer",
    square: "risk",
    topic: "prepare",
    title: "自転車保険の案内",
    scene: "liability-offer",
    text: "自治体から「自転車保険に入りましょう」というお知らせが届いた。",
    stages: ALL,
    weight: 2,
    once: true,
    choices: [
      {
        id: "join",
        label: "個人賠償責任保険に入る（年2,000円ほど）",
        effects: [{ type: "insurance", key: "liability", value: true }],
        lesson:
          "めったに起きないが、起きたら家計が大きく困ること。そういうものこそ保険で備える意味が大きい。",
        tags: ["prudent"],
      },
      {
        id: "skip",
        label: "入らない",
        effects: [],
        lesson: "保険料はかからないが、万一の時は自分で全額を払うことになる。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "car-accident",
    square: "risk",
    topic: "prepare",
    title: "車をぶつけてしまった",
    scene: "car-accident",
    text: "駐車場で車をこすってしまった。修理代は30万円。",
    stages: ["twenties", "thirties", "middle", "senior"],
    weight: 3,
    condition: (p) => hasFlag(p, "has-car"),
    choices: [
      {
        id: "insurance",
        label: "自動車保険を使う",
        effects: [
          { type: "cash", amount: -man(10) },
          { type: "happiness", amount: -1 },
        ],
        lesson:
          "自動車保険を使うと、翌年から保険料が上がることがある。修理代と、上がる保険料の合計を比べて決める。",
        tags: ["prudent"],
      },
      {
        id: "self",
        label: "自分で修理代を払う",
        effects: [{ type: "cash", amount: -man(30) }],
        lesson: "小さな修理なら、保険を使わない方が総額で安くなることもある。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "earthquake-offer",
    square: "risk",
    topic: "prepare",
    title: "地震保険を付ける？",
    scene: "earthquake-offer",
    text: "火災保険の更新の時期。地震保険も付けるか聞かれた。",
    stages: ["thirties", "middle", "senior"],
    weight: 3,
    once: true,
    condition: (p) => p.housing.kind === "own" && !p.insurance.earthquake,
    choices: [
      {
        id: "add",
        label: "地震保険も付ける（年2万円）",
        effects: [{ type: "insurance", key: "earthquake", value: true }],
        lesson:
          "地震による火災や倒壊は、火災保険だけでは補償されない。地震保険は火災保険とセットで入り、住まいの再建や生活の立て直しを助ける。",
        tags: ["prudent"],
      },
      {
        id: "skip",
        label: "付けない",
        effects: [],
        lesson: "保険料はかからないが、大きな地震の被害は自分で負担することになる。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "earthquake",
    square: "risk",
    topic: "prepare",
    title: "大きな地震",
    scene: "earthquake",
    text: "大きな地震で、家の壁や家具が大きな被害を受けた。",
    stages: ["thirties", "middle", "senior"],
    weight: 2,
    condition: (p) => p.housing.kind === "own",
    choices: [
      {
        id: "rebuild",
        label: "修理して住み続ける",
        effects: [
          { type: "insuredLoss", cost: man(400), insurance: "earthquake", coverage: 0.5 },
          { type: "happiness", amount: -6 },
        ],
        lesson:
          "地震保険の保険金は、火災保険の金額の半分までが上限。家を完全に建て直すほどではないが、生活の立て直しの大きな助けになる。",
        tags: ["prudent"],
      },
      {
        id: "minimum",
        label: "住める程度に最低限だけ直す",
        effects: [
          { type: "insuredLoss", cost: man(150), insurance: "earthquake", coverage: 0.5 },
          { type: "happiness", amount: -9 },
        ],
        lesson:
          "修理を減らせば出費は抑えられるが、不便な暮らしが続く。備えがあると選べる幅が広がる。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "long-illness",
    square: "risk",
    topic: "prepare",
    title: "体調を崩して休職",
    scene: "long-illness",
    text: "体調を崩し、半年ほど仕事を休むことになった。",
    stages: WORKING,
    weight: 2,
    condition: salaried,
    choices: [
      {
        id: "rest",
        label: "しっかり休んで治す",
        effects: [
          { type: "insuredLoss", cost: man(80), insurance: "life", coverage: 0.6 },
          { type: "happiness", amount: -4 },
        ],
        lesson:
          "会社員が入る健康保険には、病気やけがで働けない間、給料のおよそ3分の2を受け取れる傷病手当金がある（通算1年6か月まで）。足りない分を貯金や保険で備える。",
        tags: ["prudent"],
      },
      {
        id: "early",
        label: "早めに復帰する",
        effects: [
          { type: "insuredLoss", cost: man(30), insurance: "life", coverage: 0.6 },
          {
            type: "chance",
            probability: 0.4,
            success: [{ type: "insuredLoss", cost: man(80), insurance: "life", coverage: 0.6 }],
            failure: [],
          },
          { type: "happiness", amount: -6 },
        ],
        lesson: "無理に戻ると再発して、かえって長引くことがある。",
        tags: ["risky"],
      },
    ],
  },
  {
    id: "tax-refund",
    square: "bonus",
    topic: "household",
    title: "確定申告でお金が戻る？",
    scene: "tax-refund",
    text: "家族の通院費が重なった。医療費控除を申告すると税金が戻るかもしれない。",
    stages: WORKING,
    weight: 2,
    choices: [
      {
        id: "file",
        label: "スマホで確定申告する",
        effects: [
          { type: "cash", amount: man(3) },
          { type: "happiness", amount: 1 },
        ],
        lesson:
          "控除は自分で申告しないと受けられないものが多い。知っているかどうかで手取りが変わる。",
        tags: ["prudent"],
      },
      {
        id: "skip",
        label: "面倒なのでやめておく",
        effects: [],
        lesson: "制度を知らない・使わないことでもらい損ねるお金もある。",
        tags: ["neutral"],
      },
    ],
  },

  // ───────── 家族 ─────────
  {
    id: "grandparent-gift",
    square: "bonus",
    topic: "household",
    title: "祖父母からのお祝い",
    scene: "grandparent-gift",
    text: "「何かの足しに」と祖父母が100万円を贈ってくれた。",
    stages: ["start", "twenties", "thirties"],
    weight: 2,
    once: true,
    choices: [
      {
        id: "invest",
        label: "長期の積立投資に回す",
        effects: [
          { type: "cash", amount: man(100) },
          { type: "invest", asset: "worldIndex", ratioOfCash: 0.5 },
        ],
        lesson:
          "もらったお金には贈与税がかかることがあるが、1年間に受け取った合計が110万円以下なら、原則かからない。",
        tags: ["prudent"],
      },
      {
        id: "save",
        label: "預金しておく",
        effects: [{ type: "cash", amount: man(100) }],
        lesson: "急な出費や、近いうちの大きな買い物のために取っておくのも良い使い方。",
        tags: ["neutral"],
      },
      {
        id: "spend",
        label: "欲しかった物と旅行に使う",
        effects: [
          { type: "cash", amount: man(30) },
          { type: "happiness", amount: 6 },
        ],
        lesson: "感謝の気持ちを込めて、思い出に使うのも一つの選択。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "home-gift",
    square: "bonus",
    topic: "borrow",
    title: "親から住宅資金の援助",
    scene: "home-gift",
    text: "「家を買うなら少し出してあげる」と親が言ってくれた。",
    stages: ["thirties"],
    weight: 2,
    once: true,
    condition: (p) => p.housing.kind !== "own" && p.family.married,
    choices: [
      {
        id: "accept",
        label: "ありがたく受け取る（500万円）",
        effects: [
          { type: "cash", amount: man(500) },
          { type: "happiness", amount: 3 },
        ],
        lesson:
          "親や祖父母から住宅を買うためのお金をもらう場合、一定額まで贈与税がかからない特例がある（条件や期限があるので確認が必要）。",
        tags: ["prudent"],
      },
      {
        id: "decline",
        label: "自分たちの力で頑張る",
        effects: [{ type: "happiness", amount: 1 }],
        lesson: "援助を受けない選択も尊重される。無理のない予算で住まいを選ぶことが大切。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "kids-lessons",
    square: "expense",
    topic: "household",
    title: "子どもの習い事",
    scene: "kids-lessons",
    text: "子どもが「ピアノもサッカーも英語もやりたい！」と言っている。",
    stages: ["thirties", "middle"],
    weight: 3,
    once: true,
    condition: (p) => hasChildAged(p, 4, 12),
    choices: [
      {
        id: "all",
        label: "全部やらせてあげる（年36万円）",
        effects: [
          { type: "stream", id: "lessons", label: "習い事", amount: -man(36), years: 6 },
          { type: "happiness", amount: 4 },
        ],
        lesson:
          "毎月かかる教育費は、何年も続くと大きな額になる。大学の費用の準備とのバランスを考える。",
        tags: ["neutral"],
      },
      {
        id: "one",
        label: "一番やりたいものを1つ選ぶ（年12万円）",
        effects: [
          { type: "stream", id: "lessons", label: "習い事", amount: -man(12), years: 6 },
          { type: "happiness", amount: 2 },
        ],
        lesson: "子どもと一緒に優先順位を決めることも、お金の教育になる。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "private-school",
    square: "life",
    topic: "household",
    title: "中学受験する？",
    scene: "private-school",
    text: "子どもの友だちの多くが中学受験の塾に通いはじめた。",
    stages: ["thirties", "middle"],
    weight: 3,
    once: true,
    condition: (p) => hasChildAged(p, 9, 11),
    choices: [
      {
        id: "private",
        label: "受験して私立に通わせる",
        effects: [
          { type: "cash", amount: -man(100) },
          { type: "stream", id: "private-school", label: "私立の学費", amount: -man(60), years: 6 },
          { type: "happiness", amount: 2 },
        ],
        lesson:
          "私立は公立より学費が大きく増える。塾代も含めた総額と、家計の他の目標を並べて考える。",
        tags: ["neutral"],
      },
      {
        id: "public",
        label: "地元の公立に進む",
        effects: [],
        lesson: "教育にかけるお金に正解はない。家族で何を大事にしたいかで決める。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "child-university",
    square: "life",
    topic: "household",
    title: "子どもの大学進学",
    scene: "child-university",
    text: "子どもが遠くの大学に合格した！一人暮らしの仕送りも必要になる。",
    stages: ["middle"],
    weight: 4,
    once: true,
    condition: (p) => hasChildAged(p, 17, 19),
    choices: [
      {
        id: "full",
        label: "学費も仕送りも全部出す（年120万円の上乗せ）",
        effects: [
          { type: "stream", id: "allowance", label: "仕送り", amount: -man(120), years: 4 },
          { type: "happiness", amount: 4 },
        ],
        lesson: "教育費の山は老後の準備の時期と重なる。親の老後資金を削りすぎないことも大切。",
        tags: ["neutral"],
      },
      {
        id: "share",
        label: "奨学金も使い、親子で分担する（年50万円の上乗せ）",
        effects: [
          { type: "stream", id: "allowance", label: "仕送り", amount: -man(50), years: 4 },
          { type: "happiness", amount: 2 },
        ],
        lesson:
          "奨学金は子ども本人が返す借金。教育ローンは親が借りて返す。誰がいくら負担するのか、家族で話し合っておく。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "renovation",
    square: "life",
    topic: "household",
    title: "家のリフォーム",
    scene: "renovation",
    text: "家を買って年数がたち、お風呂や台所が古くなってきた。",
    stages: ["middle", "senior"],
    weight: 3,
    once: true,
    condition: (p) => p.housing.kind === "own",
    choices: [
      {
        id: "full",
        label: "水回りをまとめてリフォームする（200万円）",
        effects: [
          { type: "cash", amount: -man(200) },
          { type: "happiness", amount: 5 },
        ],
        lesson:
          "持ち家は、ローンを返し終わっても修繕にお金がかかる。将来の修繕費を毎月積み立てておくと慌てない。",
        tags: ["neutral"],
      },
      {
        id: "minimum",
        label: "壊れたところだけ直す（50万円）",
        effects: [{ type: "cash", amount: -man(50) }],
        lesson: "必要な時期まで待つのも選択肢。先延ばしで傷みが広がらないかは確かめる。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "dream-car",
    square: "life",
    topic: "borrow",
    title: "憧れの高級車",
    scene: "dream-car",
    text: "若いころからの憧れだった高級車。今なら手が届きそうだ。",
    stages: ["middle"],
    weight: 2,
    once: true,
    condition: employed,
    choices: [
      {
        id: "loan",
        label: "ローンで買う（600万円）",
        effects: [
          {
            type: "loan",
            loan: { kind: "car", balance: man(600), rateType: "fixed", rate: 0.035, yearsLeft: 7 },
          },
          { type: "cash", amount: -man(600) },
          { type: "flag", flag: "has-car" },
          { type: "happiness", amount: 7 },
        ],
        lesson:
          "車は買った瞬間から値段が下がっていく。ローンの利息と、税金・保険などの維持費も合わせて考える。",
        tags: ["risky"],
      },
      {
        id: "keep",
        label: "今の車を大切に乗る",
        effects: [{ type: "happiness", amount: 1 }],
        lesson: "欲しい物を我慢した分が、老後の自由になることもある。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "inheritance",
    square: "bonus",
    topic: "household",
    title: "親の遺産を相続",
    scene: "inheritance",
    text: "親が亡くなり、遺産の一部を受け継ぐことになった。",
    stages: ["middle", "senior"],
    weight: 2,
    once: true,
    choices: [
      {
        id: "invest",
        label: "老後のために運用する",
        effects: [
          { type: "cash", amount: man(800) },
          { type: "invest", asset: "worldIndex", ratioOfCash: 0.4 },
        ],
        lesson:
          "相続税には基礎控除（3,000万円＋600万円×法定相続人の数）があり、遺産がそれ以下なら相続税はかからない。",
        tags: ["prudent"],
      },
      {
        id: "deposit",
        label: "預金しておく",
        effects: [{ type: "cash", amount: man(800) }],
        lesson: "大きなお金が入った時は、すぐに使い道を決めず、落ち着いてから考えるのも大事。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "empty-house",
    square: "life",
    topic: "household",
    title: "実家が空き家に",
    scene: "empty-house",
    text: "誰も住まなくなった実家をどうするか、家族で話し合うことになった。",
    stages: ["middle", "senior"],
    weight: 2,
    once: true,
    choices: [
      {
        id: "sell",
        label: "売る",
        effects: [
          { type: "cash", amount: man(600) },
          { type: "happiness", amount: -1 },
        ],
        lesson:
          "家は持っているだけで固定資産税や管理の手間がかかる。使う予定がなければ、早めに決めるほど選択肢が多い。",
        tags: ["prudent"],
      },
      {
        id: "rent",
        label: "人に貸す",
        effects: [
          { type: "cash", amount: -man(150) },
          { type: "stream", id: "rental", label: "家賃収入", amount: man(50), years: 15 },
        ],
        lesson: "貸せば家賃が入るが、修繕や空室のリスクもある。不動産の収入は確定申告が必要。",
        tags: ["risky"],
      },
      {
        id: "keep",
        label: "思い出があるので、そのままにする",
        effects: [
          {
            type: "stream",
            id: "empty-house",
            label: "空き家の維持費",
            amount: -man(20),
            years: 20,
          },
          { type: "happiness", amount: 2 },
        ],
        lesson: "空き家でも固定資産税や管理費は毎年かかる。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "child-wedding",
    square: "life",
    topic: "household",
    title: "子どもの結婚",
    scene: "child-wedding",
    text: "子どもが結婚することになった！",
    stages: ["senior"],
    weight: 3,
    once: true,
    condition: (p) => p.family.childAges.some((a) => a >= 25),
    choices: [
      {
        id: "help",
        label: "結婚資金を援助する（200万円）",
        effects: [
          { type: "cash", amount: -man(200) },
          { type: "happiness", amount: 6 },
        ],
        lesson: "子どもへの援助は、自分の老後資金に余裕があるかを確かめてから。",
        tags: ["neutral"],
      },
      {
        id: "gift",
        label: "お祝いの品を贈る（20万円）",
        effects: [
          { type: "cash", amount: -man(20) },
          { type: "happiness", amount: 4 },
        ],
        lesson: "金額より気持ちが伝わることも多い。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "grandchild",
    square: "life",
    topic: "household",
    title: "孫が生まれた",
    scene: "grandchild",
    text: "初孫が生まれた！かわいくて、何でも買ってあげたくなる。",
    stages: ["senior"],
    weight: 3,
    once: true,
    condition: (p) => p.family.childAges.some((a) => a >= 25),
    choices: [
      {
        id: "education",
        label: "将来の教育費を手伝う（その都度、学費を出す）",
        effects: [
          {
            type: "stream",
            id: "grandchild",
            label: "孫の教育費の援助",
            amount: -man(20),
            years: 10,
          },
          { type: "happiness", amount: 6 },
        ],
        lesson: "祖父母が孫の学費を必要な時にその都度払う場合は、贈与税はかからない。",
        tags: ["prudent"],
      },
      {
        id: "celebrate",
        label: "お祝いを贈る（10万円）",
        effects: [
          { type: "cash", amount: -man(10) },
          { type: "happiness", amount: 5 },
        ],
        lesson: "家族の喜びにお金を使えるのは、準備をしてきたからこそ。",
        tags: ["neutral"],
      },
    ],
  },
  {
    id: "second-career",
    square: "career",
    topic: "career",
    title: "退職後の小さなお店",
    scene: "second-career",
    text: "長年の夢だった小さなカフェを開けないかと考えている。",
    stages: ["senior"],
    weight: 2,
    once: true,
    choices: [
      {
        id: "open",
        label: "退職金の一部でお店を開く（500万円）",
        effects: [
          { type: "cash", amount: -man(500) },
          {
            type: "chance",
            probability: 0.3,
            odds: { buffer: 0.15, flags: { "pension-checked": 0.05 } },
            success: [
              { type: "stream", id: "cafe", label: "お店の利益", amount: man(80), years: 10 },
              { type: "happiness", amount: 8 },
            ],
            failure: [{ type: "happiness", amount: -2 }],
          },
        ],
        lesson:
          "老後の起業は、失敗した時に取り戻す時間が短い。生活費とは別の「使ってよいお金」で挑戦する。",
        tags: ["risky"],
      },
      {
        id: "volunteer",
        label: "地域のボランティアに参加する",
        effects: [{ type: "happiness", amount: 4 }],
        lesson: "人とのつながりや役割は、お金とは別の豊かさをくれる。",
        tags: ["prudent"],
      },
    ],
  },

  // ───────── 持っている株の大きな動き ─────────
  {
    id: "growth-jackpot",
    square: "market",
    topic: "grow",
    title: "持っていた成長株が大化け！",
    scene: "growth-jackpot",
    text: "持っていた会社の新製品が世界的に大ヒット。株価が3倍になった！",
    stages: ["twenties", "thirties", "middle", "senior"],
    weight: 2,
    once: true,
    condition: (p) => holds(p, "growthStock"),
    choices: [
      {
        id: "take-half",
        label: "半分を売って利益を確定する",
        effects: [
          { type: "positionMultiplier", asset: "growthStock", multiplier: 3 },
          { type: "sellRatio", assets: ["growthStock"], ratio: 0.5 },
          { type: "happiness", amount: 6 },
        ],
        lesson: "大きく増えた資産を一部売って分散すると、その後に下がっても利益を守りやすい。",
        tags: ["prudent"],
      },
      {
        id: "hold",
        label: "まだ上がると信じて持ち続ける",
        effects: [
          { type: "positionMultiplier", asset: "growthStock", multiplier: 3 },
          { type: "happiness", amount: 7 },
        ],
        lesson: "1社に集中して大きく当たることはある。ただし、上がった株は下がる時も大きい。",
        tags: ["risky"],
      },
    ],
  },
  {
    id: "growth-scandal",
    square: "market",
    topic: "grow",
    title: "持っていた成長株で不祥事",
    scene: "growth-scandal",
    text: "持っていた会社で不正会計が発覚。株価が3分の1以下に…。",
    stages: ["twenties", "thirties", "middle", "senior"],
    weight: 2,
    condition: (p) => holds(p, "growthStock"),
    choices: [
      {
        id: "sell",
        label: "これ以上下がる前に売る",
        effects: [
          { type: "positionMultiplier", asset: "growthStock", multiplier: 0.3 },
          { type: "sellRatio", assets: ["growthStock"], ratio: 1 },
          { type: "happiness", amount: -5 },
        ],
        lesson:
          "1社だけに投資すると、その会社に何かあった時の影響をまともに受ける。分散はこれを和らげる。",
        tags: ["prudent"],
      },
      {
        id: "hold",
        label: "回復を信じて持ち続ける",
        effects: [
          { type: "positionMultiplier", asset: "growthStock", multiplier: 0.3 },
          { type: "happiness", amount: -6 },
        ],
        lesson:
          "回復することもあれば、そのまま戻らないこともある。会社が倒産すれば株の価値はなくなる。",
        tags: ["risky"],
      },
    ],
  },
  {
    id: "margin-trading",
    square: "market",
    topic: "borrow",
    title: "お金を借りて投資する？",
    scene: "margin-trading",
    text: "証券会社から「手持ちのお金より多く取引できる」という案内が届いた。話題の成長株をもっと買えそうだ。",
    stages: ["twenties", "thirties", "middle"],
    weight: 3,
    condition: (p) => employed(p) && p.age >= 22,
    choices: [
      {
        id: "leverage",
        label: "500万円借りて成長株を買う（金利3%・5年で返済）",
        effects: [
          {
            type: "loan",
            loan: {
              kind: "margin",
              balance: man(500),
              rateType: "fixed",
              rate: 0.03,
              yearsLeft: 5,
            },
          },
          { type: "investAmount", asset: "growthStock", amount: man(500) },
        ],
        lesson:
          "借りたお金で投資すると、当たれば利益は大きいが、外れても借金は残る。値下がりしても利息と返済は毎年続き、資産がマイナスになることもある。",
        tags: ["risky"],
      },
      {
        id: "own-money",
        label: "手持ちのお金の範囲で投資する",
        effects: [],
        lesson: "自分のお金だけで投資していれば、最悪でも失うのは入れた分まで。",
        tags: ["prudent"],
      },
    ],
  },
  {
    id: "investment-seminar",
    square: "trap",
    topic: "fraud",
    title: "無料の投資セミナー",
    scene: "investment-seminar",
    text: "無料セミナーに行ったら、最後に「必ず勝てる投資法」の50万円の講座をすすめられた。",
    stages: ["twenties", "thirties", "middle", "senior"],
    weight: 3,
    choices: [
      {
        id: "buy",
        label: "その場で申し込む",
        effects: [
          { type: "lose", amount: man(50), scam: true },
          { type: "happiness", amount: -4 },
        ],
        lesson:
          "「必ず勝てる」方法があるなら、人に売らずに自分で使うはず。高額な情報商材のトラブルは多い。その場で決めず、家族や消費生活センター（188）に相談する。",
        tags: ["scam"],
      },
      {
        id: "leave",
        label: "断って帰る",
        effects: [],
        lesson: "無料の場は、最後に何かを売るためのものであることが多い。",
        tags: ["prudent"],
      },
    ],
  },
];
