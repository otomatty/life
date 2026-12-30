import {
  gainExp,
  jobOf,
  recomputeGross,
  setJob,
  severancePay,
  shiftLevel,
  yearlyExp,
} from "./career";
import { BASE_HAPPINESS, COSTS, JOB_ADAPTATION, LIVING_HAPPINESS, STUDY_PLAN } from "./costs";
import { type Education, type Job, jobById, levelOf, studyYearsFor } from "./jobs";
import type { Loan } from "./loan";
import { payLoanYear } from "./loan";
import { type MarketYear, REGIME_LABEL, type Regime } from "./market";
import { clamp, man, type Yen, yen } from "./money";
import { settlePension, spousePension } from "./pension";
import { addFlag, HAPPINESS_FACTORS, type PlayerState, totalDebt, type YearReport } from "./player";
import {
  applyMarketReturns,
  buy,
  INVEST_ASSET_IDS,
  type InvestAssetId,
  raiseCash,
  rollNisaYear,
  totalFinancialAssets,
} from "./portfolio";
import type { Rng } from "./rng";
import type { Rules } from "./rules";
import { takeHomePay, takeHomeSelfEmployed } from "./tax";

const UNEMPLOYMENT_CHANCE: Record<Regime, number> = {
  boom: 0.005,
  normal: 0.01,
  recession: 0.03,
  crisis: 0.07,
};

/** 景気による賃金の水準の変化（物価の上昇に加わる分） */
const REGIME_RAISE: Record<Regime, number> = {
  boom: 0.006,
  normal: 0.002,
  recession: -0.006,
  crisis: -0.012,
};

/** 景気によるその年の収入の増減（職業ごとの「景気の影響の受けやすさ」を掛ける） */
const REGIME_INCOME: Record<Regime, number> = {
  boom: 0.08,
  normal: 0,
  recession: -0.08,
  crisis: -0.2,
};

export interface YearContext {
  yearIndex: number;
  market: MarketYear;
  rules: Rules;
  rng: Rng;
}

/** 生活費の最低ライン（開始時点の物価）。計画の生活水準と、結婚しているかで決まる。 */
export function livingFloor(p: PlayerState): Yen {
  return yen(COSTS.living[p.plan.living] * (p.family.married ? COSTS.marriedMultiplier : 1));
}

/** 今の生活費（住居費・教育費などを除く。開始時点の物価） */
export function livingSpend(p: PlayerState): Yen {
  return Math.max(livingFloor(p), p.lifestyle);
}

/** その手取り（開始時点の物価）なら、暮らしにいくら使うようになるか */
export function lifestyleTarget(p: PlayerState, realIncome: Yen): Yen {
  const { share, highIncome, highIncomeFactor } = COSTS.lifestyle;
  const rate = share[p.plan.living];
  const spend =
    rate * Math.min(realIncome, highIncome) +
    rate * highIncomeFactor * Math.max(0, realIncome - highIncome);
  return Math.max(livingFloor(p), yen(spend));
}

/**
 * 生活水準を、今年の収入に合わせて動かす。上げるのは早く、下げるのはゆっくり。
 * 収入が減って大きく切り詰めた年は true を返す。
 */
export function adjustLifestyle(p: PlayerState, realIncome: Yen): boolean {
  const current = livingSpend(p);
  const target = lifestyleTarget(p, realIncome);
  const speed = target > current ? COSTS.lifestyle.up : COSTS.lifestyle.down;
  p.lifestyle = yen(current + (target - current) * speed);
  // 自分で「節約」を選んで下げた場合は、切り詰めたとは数えない
  return p.plan.living !== "frugal" && p.lifestyle < current * 0.95;
}

/** 年間の生活費・住居費・教育費・保険料（名目）。物価の上昇を反映する。 */
export function annualExpenses(p: PlayerState, priceIndex: number): Yen {
  let real = 0;
  if (p.career.status === "student") {
    real += COSTS.studentLiving + (jobOf(p).tuitionPerYear ?? COSTS.tuition[p.career.education]);
  } else {
    real += livingSpend(p);
  }
  for (const age of p.family.childAges) {
    if (age < COSTS.childIndependentAge) real += COSTS.childBase + COSTS.education(age);
  }
  if (p.housing.kind === "parents" && p.career.status === "employed") {
    real += COSTS.parentsContribution;
  }
  if (p.housing.kind === "rent") real += p.housing.rent;
  if (p.career.status === "employed") real += STUDY_PLAN[p.plan.study].cost;
  const { premiums } = COSTS;
  if (p.insurance.medical) real += premiums.medical;
  if (p.insurance.life) real += premiums.life;
  if (p.insurance.fire && p.housing.kind === "own") real += premiums.fire;
  if (p.insurance.heavy) real += premiums.heavy;
  if (p.insurance.liability) real += premiums.liability;
  if (p.insurance.earthquake && p.housing.kind === "own") real += premiums.earthquake;
  for (const stream of p.streams) if (stream.amount < 0) real -= stream.amount;
  let nominal = yen(real * priceIndex);
  if (p.housing.kind === "own") nominal += yen(p.housing.homeValue * COSTS.homeUpkeepRate);
  return nominal;
}

export function netWorth(p: PlayerState): Yen {
  const home = p.housing.kind === "own" ? p.housing.homeValue : 0;
  return p.cash + totalFinancialAssets(p.portfolio) + home - totalDebt(p);
}

function nextLoanId(p: PlayerState): string {
  const id = `loan-${p.nextLoanId}`;
  p.nextLoanId += 1;
  return id;
}

/** 借金を追加する（IDは自動で付ける） */
export function addLoan(p: PlayerState, loan: Omit<Loan, "id">): Loan {
  const created: Loan = { ...loan, id: nextLoanId(p) };
  p.loans.push(created);
  return created;
}

/** 足りないお金を、預金→投資の売却→リボ払いの順で埋める。 */
export function coverShortfall(p: PlayerState, rules: Rules, notes: string[]): Yen {
  let tax = 0;
  if (p.cash >= 0) return tax;
  const fromDeposit = Math.min(p.portfolio.deposit, -p.cash);
  if (fromDeposit > 0) {
    p.portfolio.deposit -= fromDeposit;
    p.cash += fromDeposit;
    notes.push("お金が足りず、定期預金を取り崩した");
  }
  if (p.cash < 0) {
    const raised = raiseCash(p.portfolio, -p.cash, rules);
    if (raised.net > 0) {
      p.cash += raised.net;
      tax += raised.tax;
      p.stats.forcedSales += 1;
      notes.push("お金が足りず、投資を売って生活費に充てた");
    }
  }
  if (p.cash < 0 && p.career.status === "student") {
    // 在学中の不足は、貸与型の奨学金でまかなう（卒業後に返す）
    const shortfall = -p.cash;
    const existing = p.loans.find((l) => l.kind === "scholarship");
    if (existing) existing.balance += shortfall;
    else {
      addLoan(p, {
        kind: "scholarship",
        balance: shortfall,
        rateType: "fixed",
        rate: COSTS.studentLoan.rate,
        yearsLeft: COSTS.studentLoan.years,
        graceUntilAge: p.career.graduateAge,
      });
    }
    p.cash = 0;
    notes.push("学費と生活費が足りない分を、奨学金（貸与型）で借りた");
  }
  if (p.cash < 0) {
    const shortfall = -p.cash;
    const existing = p.loans.find((l) => l.kind === "revolving");
    if (existing) {
      existing.balance += shortfall;
      existing.fixedPayment = Math.max(existing.fixedPayment ?? 0, yen(existing.balance * 0.25));
    } else {
      addLoan(p, {
        kind: "revolving",
        balance: shortfall,
        rateType: "fixed",
        rate: COSTS.revolvingRate,
        yearsLeft: 0,
        fixedPayment: Math.max(man(12), yen(shortfall * 0.25)),
      });
    }
    p.cash = 0;
    notes.push("それでも足りず、リボ払いで借りた（手数料は年15%）");
  }
  return tax;
}

/**
 * リボ払いの残高が返せない水準までふくらんだら、債務整理をした扱いにする。
 * 以後の利息はなくなり5年で返すが、幸福度が大きく下がり、記録が残る。
 */
export function restructureIfOverwhelmed(
  p: PlayerState,
  priceIndex: number,
  notes: string[],
): boolean {
  const index = p.loans.findIndex((l) => l.kind === "revolving");
  const revolving = p.loans[index];
  if (!revolving) return false;
  const limit = Math.max(yen(man(300) * priceIndex), yen(p.career.gross * 0.8));
  if (revolving.balance <= limit) return false;
  p.loans[index] = {
    id: revolving.id,
    kind: "restructured",
    balance: revolving.balance,
    rateType: "fixed",
    rate: 0,
    yearsLeft: 5,
  };
  addFlag(p, "debt-restructured");
  notes.push(
    "返済が追いつかず、専門家に相談して債務整理をした。今後の利息はなくなったが、しばらくは新たな借入やカードの利用が難しくなる",
  );
  return true;
}

function allocationWeights(p: PlayerState): [InvestAssetId, number][] {
  const entries = INVEST_ASSET_IDS.map((id) => [id, Math.max(0, p.plan.allocation[id])] as const);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  if (total <= 0) return [["worldIndex", 1]];
  return entries.filter(([, w]) => w > 0).map(([id, w]) => [id, w / total]);
}

/** お金を商品に振り分けて買う。NISAを使う設定なら、つみたて枠→成長枠→課税口座の順に入れる。 */
export function investAmount(p: PlayerState, asset: InvestAssetId, amount: Yen, rules: Rules): Yen {
  let rest = Math.min(amount, Math.max(0, p.cash));
  const spent = rest;
  if (rest <= 0) return 0;
  if (p.plan.useNisa) {
    rest = buy(p.portfolio, "tsumitate", asset, rest, rules, p.age).rejected;
    rest = buy(p.portfolio, "growth", asset, rest, rules, p.age).rejected;
  }
  buy(p.portfolio, "taxable", asset, rest, rules, p.age);
  p.cash -= spent;
  return spent;
}

/** 同じ仕事を続けた年数に応じた、やりがい・負担の重さ。 */
export function jobHappinessWeight(years: number): number {
  const { yearly, floor } = JOB_ADAPTATION;
  return floor + (1 - floor) * yearly ** Math.max(0, years);
}

/** 1年分の決算。プレイヤーの状態を直接書き換え、結果の報告を返す。 */
export function settleYear(p: PlayerState, ctx: YearContext): YearReport {
  const { market, rules, rng, yearIndex } = ctx;
  const notes: string[] = [];
  const priceIndex = market.priceIndex;
  rollNisaYear(p.portfolio, yearIndex);

  // 1. 進路と仕事
  if (p.career.status === "student" && p.age >= p.career.graduateAge) {
    p.career.status = "employed";
    p.career.jobChangedAt = p.age;
    recomputeGross(p);
    notes.push(`卒業して「${jobOf(p).name}」として働き始めた`);
  }
  // 年齢で続けられない職業（スポーツ選手など）は、次の仕事に移る
  const exit = jobOf(p).exit;
  if (p.career.status === "employed" && exit && p.age >= exit.age) {
    const before = jobOf(p).name;
    setJob(p, exit.to, Math.max(2, Math.ceil(p.career.level / 2)));
    notes.push(`${before}を引退し、「${jobById(exit.to).name}」として第二の人生を歩み始めた`);
  }
  const job = jobOf(p);
  let income = 0;
  let taxes = 0;
  let grossThisYear = 0;
  /** 退職金などの一時金（生活水準を決める収入には入れない） */
  let oneOff = 0;
  if (p.career.status === "student") {
    income += yen((COSTS.parentSupport + COSTS.partTime) * priceIndex);
  } else if (p.career.status === "employed") {
    if (p.age >= p.career.retireAge) {
      const severance = severancePay(p);
      p.career.status = "retired";
      income += severance;
      oneOff += severance;
      notes.push("定年で退職し、退職金を受け取った");
    } else {
      // その年の収入 = 額面年収 × 景気の影響 × 職業ごとのブレ
      let factor = 1 + job.cyclicality * REGIME_INCOME[market.regime];
      if (job.volatility > 0) {
        factor *= Math.exp(job.volatility * rng.normal() - (job.volatility * job.volatility) / 2);
        if (factor >= 1.3) notes.push("今年は仕事が絶好調で、収入が大きく増えた");
        else if (factor <= 0.75) notes.push("今年は仕事が少なく、収入が大きく減った");
      }
      let gross = yen(p.career.gross * factor);
      if (job.layoffRisk > 0 && rng.chance(UNEMPLOYMENT_CHANCE[market.regime] * job.layoffRisk)) {
        gross = yen(gross * 0.5);
        notes.push("勤め先の業績悪化で一時的に職を失い、収入が半分になった");
      }
      grossThisYear = gross;
      if (job.kind === "selfEmployed") {
        const pay = takeHomeSelfEmployed(gross, p.age, rules);
        income += pay.takeHome;
        taxes += pay.incomeTax + pay.residentTax + pay.socialInsurance;
      } else {
        const pay = takeHomePay(gross, p.age, rules);
        income += pay.takeHome;
        taxes += pay.incomeTax + pay.residentTax + pay.socialInsurance;
        p.career.employeeMonths += 12;
        p.career.earningsTotal += yen(
          Math.min(gross, rules.socialInsurance.annualCap) / priceIndex,
        );
      }
      // 経験値がたまり、レベルアップに挑戦する
      gainExp(p, yearlyExp(p), rng, notes);
      if (job.slump > 0 && p.career.level >= 3 && rng.chance(job.slump)) {
        shiftLevel(p, -1);
        notes.push(
          `人気や業績が落ち込み、「${levelOf(job, p.career.level).title}」に戻ってしまった`,
        );
      }
    }
  }
  income += settlePension(p, rules, priceIndex, notes);
  income += spousePension(p, rules, priceIndex);
  if (p.family.married && p.family.spouseGross > 0 && p.age < COSTS.spouseWork.endAge) {
    const spouse = takeHomePay(yen(p.family.spouseGross * priceIndex), p.age, rules);
    income += spouse.takeHome;
    taxes += spouse.incomeTax + spouse.residentTax + spouse.socialInsurance;
  }

  // 毎年続く収入（副業・家賃収入など。手取りの概算）
  for (const stream of p.streams) {
    if (stream.amount > 0) income += yen(stream.amount * priceIndex);
  }

  // 2. 住まい（実家→1人暮らし→家族向け賃貸）
  if (
    p.housing.kind === "parents" &&
    p.career.status === "employed" &&
    (p.age >= 25 || p.family.married)
  ) {
    p.housing = {
      kind: "rent",
      rent: p.family.married ? COSTS.rentFamily : COSTS.rentSingle,
      homeValue: 0,
    };
    notes.push("実家を出て賃貸に住み始めた");
  }
  if (
    p.housing.kind === "rent" &&
    p.family.childAges.length > 0 &&
    p.housing.rent < COSTS.rentFamily
  ) {
    p.housing.rent = COSTS.rentFamily;
    notes.push("家族が増えて広い部屋に引っ越した");
  }

  // 3. 支出と返済。生活水準は、今年の収入（退職金などの一時金を除く）に合わせて動く
  let squeezed = false;
  if (p.career.status !== "student") {
    squeezed = adjustLifestyle(p, yen((income - oneOff) / priceIndex));
    if (squeezed)
      notes.push("収入が減り、暮らしを切り詰めた。一度上げた生活水準は、すぐには下げられない");
  }
  const expenses = annualExpenses(p, priceIndex);
  let loanPayments = 0;
  for (const loan of p.loans) {
    const result = payLoanYear(loan, market.policyRate, p.age);
    loanPayments += result.payment;
    p.stats.interestPaid += result.interest;
  }
  if (p.loans.some((l) => l.kind === "revolving" && l.balance > 0)) p.stats.revolvingYears += 1;
  p.loans = p.loans.filter((l) => l.balance > 0);
  p.cash += income - expenses - loanPayments;
  for (const stream of p.streams) stream.yearsLeft -= 1;
  p.streams = p.streams.filter((s) => s.yearsLeft > 0);

  // 4. 先取りの積立
  let invested = 0;
  const investBudget = p.plan.monthlyInvest * 12;
  if (investBudget > 0 && p.cash > 0) {
    const budget = Math.min(investBudget, p.cash);
    for (const [asset, weight] of allocationWeights(p)) {
      invested += investAmount(p, asset, yen(budget * weight), rules);
    }
    if (budget < investBudget) notes.push("お金が足りず、予定どおりには積み立てられなかった");
  }
  const depositBudget = Math.min(p.plan.monthlyDeposit * 12, Math.max(0, p.cash));
  if (depositBudget > 0) {
    p.cash -= depositBudget;
    p.portfolio.deposit += depositBudget;
  }

  // 5. 市場の値動き
  const returns = applyMarketReturns(p.portfolio, market, rules);
  taxes += returns.depositTax;
  if (p.housing.kind === "own") {
    p.housing.homeValue = yen(
      p.housing.homeValue * (1 + market.inflation) * (1 - COSTS.homeDepreciation),
    );
  }

  // 6. 足りなければ取り崩し・借入
  taxes += coverShortfall(p, rules, notes);
  p.stats.taxPaid += taxes;
  const restructured = restructureIfOverwhelmed(p, priceIndex, notes);

  // 7. 幸福度
  const monthly = expenses / 12;
  const buffer = monthly > 0 ? (p.cash + p.portfolio.deposit) / monthly : 12;
  const working = p.career.status === "employed";
  const factors = {
    event: p.happinessFromEvents,
    living: LIVING_HAPPINESS[p.plan.living],
    job: working ? job.happiness * jobHappinessWeight(p.age - p.career.jobChangedAt) : 0,
    study: working ? STUDY_PLAN[p.plan.study].happiness : 0,
    savings: buffer >= 6 ? 1 : 0,
    shortage: buffer < 1 ? -2 : 0,
    revolving: p.loans.some((l) => l.kind === "revolving") ? -3 : 0,
    restructured: restructured ? -15 : 0,
    squeezed: squeezed ? -1 : 0,
    drift: 0,
    limit: 0,
  };
  // 出来事の分はすでに反映済み。決算の分を足してから、ふだんの幸福度に近づける。
  let happiness = p.happiness + factors.living;
  happiness += factors.job + factors.study;
  happiness += factors.revolving;
  happiness += factors.restructured;
  happiness += factors.squeezed;
  happiness += factors.shortage + factors.savings;
  factors.drift = (BASE_HAPPINESS - happiness) * 0.05;
  happiness += factors.drift;
  p.happiness = clamp(happiness, 0, 100);
  factors.limit = p.happiness - happiness;
  p.happinessFromEvents = 0;

  // 8. 来年に向けて（昇給・加齢）
  // 賃金の水準は物価と景気で変わる。昇給の中心はレベルアップ。
  p.career.wageIndex *= 1 + Math.max(-0.03, market.inflation + REGIME_RAISE[market.regime]);
  if (p.career.status !== "retired") recomputeGross(p);
  const report: YearReport = {
    yearIndex,
    age: p.age,
    regime: REGIME_LABEL[market.regime],
    income,
    expenses,
    loanPayments,
    invested,
    investmentGain: returns.investmentGain,
    taxes,
    cash: p.cash,
    financialAssets: totalFinancialAssets(p.portfolio),
    debt: totalDebt(p),
    netWorth: netWorth(p),
    realNetWorth: yen(netWorth(p) / priceIndex),
    livingCost: expenses,
    lifestyle: p.career.status === "student" ? 0 : livingSpend(p),
    happiness: p.happiness,
    happinessFactors: HAPPINESS_FACTORS.flatMap((id) =>
      factors[id] === 0 ? [] : [{ id, amount: factors[id] }],
    ),
    jobId: p.career.jobId,
    jobLevel: p.career.level,
    gross: grossThisYear,
    notes,
  };
  p.history.push(report);
  p.age += 1;
  p.family.childAges = p.family.childAges.map((a) => a + 1);
  return report;
}

export interface TuitionEstimate {
  /** 卒業までの年数 */
  years: number;
  /** 1年の学費（開始時点の物価） */
  perYear: Yen;
  /** 卒業までの学費 */
  total: Yen;
  /** 支援とアルバイトで足りず、奨学金になる額の目安 */
  scholarship: Yen;
}

/**
 * 進学する進路の学費と、奨学金になる不足の目安（開始時点の物価）。
 * 在学中の収入と支出は決算と同じ（親の支援・アルバイト・学生の生活費・学費）。
 * 最初の現金30万円も、決算と同じく不足の穴埋めに使う。将来の物価上昇は含めない。
 */
export function estimatedTuition(job: Job, education: Education): TuitionEstimate {
  const years = studyYearsFor(job, education);
  const perYear = job.tuitionPerYear ?? COSTS.tuition[education];
  // createPlayer が最初に持たせる現金
  let cash = man(30);
  let scholarship = 0;
  const yearly = COSTS.parentSupport + COSTS.partTime - COSTS.studentLiving - perYear;
  for (let i = 0; i < years; i++) {
    cash += yearly;
    if (cash < 0) {
      scholarship += -cash;
      cash = 0;
    }
  }
  return { years, perYear, total: yen(perYear * years), scholarship: yen(scholarship) };
}
