import { jobOf } from "../career";
import { expToNext, levelOf, MAX_JOB_LEVEL } from "../jobs";
import { currentRate } from "../loan";
import type { MarketYear } from "../market";
import type { Yen } from "../money";
import {
  deferredPensionCost,
  deferredPensionIncrease,
  qualifiesForDisabilityPension,
} from "../pension";
import type { PlayerState } from "../player";
import { ACCOUNTS } from "../portfolio";
import type { Rules } from "../rules";

import { effectiveProbability } from "./effects";
import type { Effect } from "./types";

/**
 * 選択肢の「見込み」をざっくり見積もる。
 * - CPUの対戦相手が、状況に合わせてリスクを取るかどうかを決めるのに使う
 * - バランス検証で、勝負の選択肢が有利・不利になりすぎていないかを見るのに使う
 * 正確な計算ではなく、判断のための目安（円に換算した期待値と、最悪の場合の損）。
 */
export interface EvaluateContext {
  market: MarketYear;
  news: MarketYear | null;
  /** 幸福度1ポイントを何円とみなすか */
  happinessValue: Yen;
  rules: Rules;
}

export interface Estimate {
  /** 期待値（円。将来の収入の変化も概算で含む） */
  expected: number;
  /** 最悪の場合に、すぐ出ていくお金（マイナスの値） */
  worst: number;
}

const ZERO: Estimate = { expected: 0, worst: 0 };

function yearsOfWorkLeft(p: PlayerState): number {
  if (p.career.status === "retired") return 0;
  return Math.max(
    0,
    Math.min(15, Math.min(65, p.career.retireAge) - Math.max(p.age, p.career.graduateAge)),
  );
}

/** 収入が ratio 倍になることの価値（手取りと将来の不確かさを見込んで割り引く） */
function salaryValue(p: PlayerState, ratio: number): number {
  return p.career.gross * (ratio - 1) * yearsOfWorkLeft(p) * 0.6;
}

/** 1レベル上がることの価値 */
function levelValue(p: PlayerState, delta: number): number {
  if (p.career.status === "retired") return 0;
  const job = jobOf(p);
  const from = levelOf(job, p.career.level).gross;
  const to = levelOf(job, Math.min(MAX_JOB_LEVEL, Math.max(1, p.career.level + delta))).gross;
  return from > 0 ? salaryValue(p, to / from) : 0;
}

function estimateOne(p: PlayerState, e: Effect, ctx: EvaluateContext): Estimate {
  const { rules } = ctx;
  const scale = ctx.market.priceIndex;
  const cash = Math.max(0, p.cash);
  switch (e.type) {
    case "cash": {
      const v = e.amount * scale;
      return { expected: v, worst: Math.min(0, v) };
    }
    case "cashRatioOfGross": {
      const v = p.career.gross * e.ratio;
      return { expected: v, worst: Math.min(0, v) };
    }
    case "happiness":
      return { expected: e.amount * ctx.happinessValue, worst: 0 };
    case "loan": {
      // 借りたお金は返すので差し引きゼロ。利息の分だけ損をする。
      const rate = currentRate({ ...e.loan, id: "" }, ctx.market.policyRate);
      const years = e.loan.kind === "revolving" ? 4 : Math.max(1, e.loan.yearsLeft);
      return { expected: -e.loan.balance * scale * rate * years * 0.55, worst: 0 };
    }
    case "insuredLoss": {
      const cost = e.cost * scale * (p.insurance[e.insurance] ? 1 - e.coverage : 1);
      return { expected: -cost, worst: -cost };
    }
    case "lose": {
      const v = -e.amount * scale;
      return { expected: v, worst: v };
    }
    case "salary":
      return { expected: salaryValue(p, e.ratio), worst: 0 };
    case "exp": {
      if (p.career.level >= MAX_JOB_LEVEL) return ZERO;
      const share = Math.min(1, e.amount / expToNext(p.career.level));
      return { expected: levelValue(p, 1) * share * jobOf(p).breakthrough, worst: 0 };
    }
    case "level":
      return { expected: levelValue(p, e.delta), worst: 0 };
    case "stream": {
      const v = e.amount * scale * e.years * 0.85;
      return { expected: v, worst: 0 };
    }
    case "disabilityPension": {
      if (!qualifiesForDisabilityPension(p, rules)) return ZERO;
      return { expected: rules.pension.disabilityGrade2 * scale * e.years * 0.85, worst: 0 };
    }
    case "payDeferredPension": {
      const cost = deferredPensionCost(p, rules, scale);
      const increase = deferredPensionIncrease(p, rules);
      return { expected: -cost + increase * scale * 20 * 0.6, worst: -cost };
    }
    case "studentPension":
      // 猶予の申請は、その場のお金を増減させない。
      return ZERO;
    case "pensionEstimate":
      // 見込み額を読むだけなので、お金も年金の記録も変えない。
      return ZERO;
    case "refinanceToFixed": {
      const v = -e.fee * scale;
      return { expected: v, worst: v };
    }
    case "speculate": {
      const stake = cash * e.ratioOfCash;
      const pw = effectiveProbability(p, ctx.news, ctx.market.priceIndex, e.winProbability, e.odds);
      return {
        expected: stake * (pw * e.winMultiple + (1 - pw) * e.loseMultiple - 1),
        worst: stake * (e.loseMultiple - 1),
      };
    }
    case "positionMultiplier": {
      let value = 0;
      for (const account of ACCOUNTS) value += p.portfolio.positions[account][e.asset].value;
      const v = value * (e.multiplier - 1);
      return { expected: v, worst: 0 };
    }
    case "chance": {
      const pr = effectiveProbability(p, ctx.news, ctx.market.priceIndex, e.probability, e.odds);
      const s = estimateEffects(p, e.success, ctx);
      const f = estimateEffects(p, e.failure, ctx);
      return {
        expected: pr * s.expected + (1 - pr) * f.expected,
        worst: Math.min(s.worst, f.worst),
      };
    }
    default:
      // 保険・結婚・住宅・積立の設定など、お金に単純には換算できないものは0とみなす
      return ZERO;
  }
}

export function estimateEffects(
  p: PlayerState,
  effects: readonly Effect[],
  ctx: EvaluateContext,
): Estimate {
  let expected = 0;
  let worst = 0;
  for (const e of effects) {
    const one = estimateOne(p, e, ctx);
    expected += one.expected;
    worst += one.worst;
  }
  return { expected, worst };
}
