import { type Yen, yen } from "./money";

export type LoanKind = "mortgage" | "scholarship" | "car" | "revolving" | "restructured" | "margin";
export type RateType = "fixed" | "variable";

export const LOAN_LABEL: Record<LoanKind, string> = {
  mortgage: "住宅ローン",
  scholarship: "奨学金（貸与型）",
  car: "自動車ローン",
  revolving: "リボ払い",
  restructured: "債務整理後の返済",
  margin: "投資のための借入",
};

export interface Loan {
  id: string;
  kind: LoanKind;
  balance: Yen;
  rateType: RateType;
  /** 固定金利ならその金利。変動金利なら政策金利に上乗せする幅。 */
  rate: number;
  /** 残りの返済年数。リボ払いは0で、毎年の返済額が決まっているだけ。 */
  yearsLeft: number;
  /** リボ払いの年間返済額 */
  fixedPayment?: Yen;
  /** 返済を始める年齢（奨学金は卒業後から） */
  graceUntilAge?: number;
}

export function currentRate(loan: Loan, policyRate: number): number {
  return loan.rateType === "variable" ? policyRate + loan.rate : loan.rate;
}

/** 元利均等返済の年間返済額 */
export function amortizedPayment(balance: Yen, rate: number, years: number): Yen {
  if (balance <= 0) return 0;
  if (years <= 1) return yen(balance * (1 + rate));
  if (rate === 0) return yen(balance / years);
  const factor = (1 + rate) ** years;
  return yen((balance * rate * factor) / (factor - 1));
}

export interface LoanYearResult {
  payment: Yen;
  interest: Yen;
  principal: Yen;
}

/** 1年分の返済を行う。返済額は呼び出し側が手元のお金から払う。 */
export function payLoanYear(loan: Loan, policyRate: number, age: number): LoanYearResult {
  if (loan.balance <= 0) return { payment: 0, interest: 0, principal: 0 };
  const rate = currentRate(loan, policyRate);
  const interest = yen(loan.balance * rate);
  if (loan.graceUntilAge !== undefined && age < loan.graceUntilAge) {
    // 在学中は返済なし（貸与型奨学金の多くは在学中の利息もかからない扱いに近い）
    return { payment: 0, interest: 0, principal: 0 };
  }
  let payment: Yen;
  if (loan.kind === "revolving") {
    // 残高に応じた最低返済（利息＋残高の10%）を下回らないようにする
    const minimum = interest + yen(loan.balance * 0.1);
    payment = Math.min(loan.balance + interest, Math.max(loan.fixedPayment ?? 0, minimum));
  } else {
    payment = Math.min(
      loan.balance + interest,
      amortizedPayment(loan.balance, rate, loan.yearsLeft),
    );
    loan.yearsLeft = Math.max(0, loan.yearsLeft - 1);
  }
  const principal = payment - interest;
  loan.balance = Math.max(0, loan.balance - principal);
  return { payment, interest, principal };
}

/** 繰り上げ返済。返した分だけ利息が減る。 */
export function prepay(loan: Loan, amount: Yen): Yen {
  const paid = Math.min(loan.balance, Math.max(0, yen(amount)));
  loan.balance -= paid;
  return paid;
}

/** 完済までに払う利息の合計（金利が変わらないと仮定） */
export function totalInterestIfHeld(loan: Loan, policyRate: number): Yen {
  const { graceUntilAge: _ignored, ...rest } = loan;
  const copy: Loan = { ...rest };
  let total = 0;
  for (let i = 0; i < 100 && copy.balance > 0; i++) {
    total += payLoanYear(copy, policyRate, 0).interest;
  }
  return total;
}
