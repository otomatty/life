import { COSTS } from "./costs";
import { type Yen, yen } from "./money";
import type { Rules } from "./rules";

export interface TakeHomeBreakdown {
  gross: Yen;
  socialInsurance: Yen;
  incomeTax: Yen;
  residentTax: Yen;
  takeHome: Yen;
}

/** 給与所得控除（簡易モデル。令和8年分の最低保障額の特例は省略） */
export function salaryIncomeDeduction(gross: Yen, rules: Rules): Yen {
  const { salaryDeduction, salaryDeductionMin, salaryDeductionMax } = rules.incomeTax;
  for (const [upper, rate, add] of salaryDeduction) {
    if (gross <= upper) {
      return Math.min(gross, Math.max(salaryDeductionMin, yen(gross * rate + add)));
    }
  }
  return salaryDeductionMax;
}

export function socialInsurancePremium(gross: Yen, age: number, rules: Rules): Yen {
  const { employeeRate, longTermCareRate, annualCap } = rules.socialInsurance;
  const rate = employeeRate + (age >= 40 && age < 65 ? longTermCareRate : 0);
  return yen(Math.min(gross, annualCap) * rate);
}

export function incomeTaxOn(taxableIncome: Yen, rules: Rules): Yen {
  if (taxableIncome <= 0) return 0;
  // 課税所得は1,000円未満切り捨て
  const base = Math.floor(taxableIncome / 1000) * 1000;
  for (const [upper, rate, deduction] of rules.incomeTax.brackets) {
    if (base <= upper) {
      const tax = base * rate - deduction;
      return Math.max(0, yen(tax * (1 + rules.incomeTax.reconstructionSurtax)));
    }
  }
  return 0;
}

/** 額面年収から手取りを概算する。 */
export function takeHomePay(gross: Yen, age: number, rules: Rules): TakeHomeBreakdown {
  if (gross <= 0) {
    return { gross: 0, socialInsurance: 0, incomeTax: 0, residentTax: 0, takeHome: 0 };
  }
  const socialInsurance = socialInsurancePremium(gross, age, rules);
  const salaryIncome = gross - salaryIncomeDeduction(gross, rules);
  const incomeTax = incomeTaxOn(
    salaryIncome - socialInsurance - rules.incomeTax.basicDeduction,
    rules,
  );
  const residentBase = salaryIncome - socialInsurance - rules.residentTax.basicDeduction;
  const residentTax =
    residentBase > 0 ? yen(residentBase * rules.residentTax.rate) + rules.residentTax.perCapita : 0;
  return {
    gross,
    socialInsurance,
    incomeTax,
    residentTax,
    takeHome: gross - socialInsurance - incomeTax - residentTax,
  };
}

/**
 * 自営業・フリーランスの手取りを概算する。income は経費を引いたあとの所得。
 * 国民年金（定額）と国民健康保険（概算）を払い、青色申告特別控除を受ける前提。
 */
export function takeHomeSelfEmployed(income: Yen, age: number, rules: Rules): TakeHomeBreakdown {
  if (income <= 0) {
    return { gross: 0, socialInsurance: 0, incomeTax: 0, residentTax: 0, takeHome: 0 };
  }
  const { rate, cap, min } = COSTS.nationalHealth;
  const health = Math.min(cap, Math.max(min, yen(income * rate)));
  const pension = age >= 20 && age < 60 ? rules.selfEmployed.nationalPensionAnnual : 0;
  const socialInsurance = Math.min(income, health + pension);
  const businessIncome = Math.max(0, income - rules.selfEmployed.blueReturnDeduction);
  const incomeTax = incomeTaxOn(
    businessIncome - socialInsurance - rules.incomeTax.basicDeduction,
    rules,
  );
  const residentBase = businessIncome - socialInsurance - rules.residentTax.basicDeduction;
  const residentTax =
    residentBase > 0 ? yen(residentBase * rules.residentTax.rate) + rules.residentTax.perCapita : 0;
  return {
    gross: income,
    socialInsurance,
    incomeTax,
    residentTax,
    takeHome: income - socialInsurance - incomeTax - residentTax,
  };
}

/** 老齢基礎年金（年額）。保険料を納めた月数に比例する。 */
export function basicPension(paidMonths: number, rules: Rules): Yen {
  const { basicFull, basicFullMonths } = rules.pension;
  return yen(basicFull * Math.min(1, Math.max(0, paidMonths) / basicFullMonths));
}

/** 老齢厚生年金の報酬比例部分（年額）。会社員だった月数と、その間の平均年収から概算する。 */
export function earningsRelatedPension(
  employeeMonths: number,
  averageAnnualEarnings: Yen,
  rules: Rules,
): Yen {
  return yen((averageAnnualEarnings / 12) * rules.pension.earningsRelatedRate * employeeMonths);
}
