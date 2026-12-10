import { describe, expect, test } from "bun:test";
import {
  amortizedPayment,
  buy,
  createPortfolio,
  formatYen,
  generateMarketPath,
  incomeTaxOn,
  type Loan,
  man,
  nisaRoom,
  payLoanYear,
  Rng,
  RULES_2026,
  rollNisaYear,
  salaryIncomeDeduction,
  sell,
  takeHomePay,
} from "../src/index";

const rules = RULES_2026;

describe("乱数", () => {
  test("同じ種からは同じ列が出る", () => {
    const a = new Rng(42);
    const b = new Rng(42);
    const xs = Array.from({ length: 5 }, () => a.next());
    const ys = Array.from({ length: 5 }, () => b.next());
    expect(xs).toEqual(ys);
  });

  test("状態から再開しても続きが同じ", () => {
    const a = new Rng(7);
    a.next();
    const resumed = new Rng(a.state);
    expect(resumed.next()).toBe(a.next());
  });

  test("重みが0のものは選ばれない", () => {
    const rng = new Rng(1);
    for (let i = 0; i < 200; i++) {
      expect(rng.weighted(["a", "b"], (x) => (x === "a" ? 0 : 1))).toBe("b");
    }
  });
});

describe("お金の表示", () => {
  test("万円・億円で表示する", () => {
    expect(formatYen(man(123))).toBe("123万円");
    expect(formatYen(man(12_345))).toBe("1億2,345万円");
    expect(formatYen(-man(50))).toBe("-50万円");
    expect(formatYen(8_000)).toBe("8,000円");
  });
});

describe("税と手取り", () => {
  test("給与所得控除は区分の境目でつながっている", () => {
    expect(salaryIncomeDeduction(man(190), rules)).toBe(man(65));
    expect(salaryIncomeDeduction(man(360), rules)).toBe(man(116));
    expect(salaryIncomeDeduction(man(660), rules)).toBe(man(176));
    expect(salaryIncomeDeduction(man(850), rules)).toBe(man(195));
    expect(salaryIncomeDeduction(man(2000), rules)).toBe(man(195));
  });

  test("所得税は速算表どおり（復興特別所得税を含む）", () => {
    // 課税所得300万円: 300万×10%-97,500 = 202,500円 → ×1.021
    expect(incomeTaxOn(man(300), rules)).toBe(Math.round(202_500 * 1.021));
    expect(incomeTaxOn(0, rules)).toBe(0);
  });

  test("手取りは額面のおおむね7〜8割で、年収が増えるほど増える", () => {
    let previous = 0;
    for (const gross of [200, 300, 400, 600, 800, 1000, 1500]) {
      const pay = takeHomePay(man(gross), 30, rules);
      const ratio = pay.takeHome / pay.gross;
      expect(ratio).toBeGreaterThan(0.6);
      expect(ratio).toBeLessThan(0.86);
      expect(pay.takeHome).toBeGreaterThan(previous);
      previous = pay.takeHome;
    }
  });

  test("40歳からは介護保険料のぶん手取りが少し減る", () => {
    const at39 = takeHomePay(man(500), 39, rules);
    const at40 = takeHomePay(man(500), 40, rules);
    expect(at40.socialInsurance).toBeGreaterThan(at39.socialInsurance);
  });
});

describe("NISAと課税口座", () => {
  test("つみたて投資枠は年120万円まで、対象外の商品は買えない", () => {
    const p = createPortfolio();
    rollNisaYear(p, 1);
    expect(buy(p, "tsumitate", "worldIndex", man(150), rules, 20)).toEqual({
      bought: man(120),
      rejected: man(30),
    });
    expect(buy(p, "tsumitate", "growthStock", man(10), rules, 20).bought).toBe(0);
  });

  test("年が変わると年間枠が戻る", () => {
    const p = createPortfolio();
    rollNisaYear(p, 1);
    buy(p, "tsumitate", "worldIndex", man(120), rules, 20);
    expect(nisaRoom(p, rules).tsumitate).toBe(0);
    rollNisaYear(p, 2);
    expect(nisaRoom(p, rules).tsumitate).toBe(man(120));
  });

  test("生涯枠は1,800万円（成長投資枠は1,200万円）", () => {
    const p = createPortfolio();
    for (let year = 1; year <= 10; year++) {
      rollNisaYear(p, year);
      buy(p, "tsumitate", "worldIndex", man(120), rules, 30);
      buy(p, "growth", "worldIndex", man(240), rules, 30);
    }
    const room = nisaRoom(p, rules);
    expect(room.lifetime).toBe(0);
    expect(p.positions.growth.worldIndex.cost).toBe(man(1200));
    expect(p.positions.tsumitate.worldIndex.cost).toBe(man(600));
  });

  test("売った分の生涯枠は翌年に戻る", () => {
    const p = createPortfolio();
    for (let year = 1; year <= 10; year++) {
      rollNisaYear(p, year);
      buy(p, "tsumitate", "worldIndex", man(120), rules, 30);
      buy(p, "growth", "worldIndex", man(240), rules, 30);
    }
    sell(p, "growth", "worldIndex", man(100), rules);
    expect(nisaRoom(p, rules).lifetime).toBe(0);
    rollNisaYear(p, 11);
    expect(nisaRoom(p, rules).lifetime).toBe(man(100));
  });

  test("課税口座の利益には20.315%、NISAは非課税", () => {
    const p = createPortfolio();
    rollNisaYear(p, 1);
    buy(p, "taxable", "worldIndex", man(100), rules, 30);
    buy(p, "tsumitate", "worldIndex", man(100), rules, 30);
    p.positions.taxable.worldIndex.value = man(200);
    p.positions.tsumitate.worldIndex.value = man(200);
    const taxable = sell(p, "taxable", "worldIndex", man(200), rules);
    const nisa = sell(p, "tsumitate", "worldIndex", man(200), rules);
    expect(taxable.tax).toBe(Math.round(man(100) * 0.20315));
    expect(nisa.tax).toBe(0);
    expect(nisa.net - taxable.net).toBe(taxable.tax);
  });

  test("18歳未満はNISAで買えない（2026年度の制度）", () => {
    const p = createPortfolio();
    expect(buy(p, "tsumitate", "worldIndex", man(10), rules, 17).bought).toBe(0);
  });
});

describe("ローン", () => {
  test("元利均等返済は期間内に完済する", () => {
    const loan: Loan = {
      id: "l",
      kind: "mortgage",
      balance: man(3000),
      rateType: "fixed",
      rate: 0.015,
      yearsLeft: 35,
    };
    let paid = 0;
    for (let i = 0; i < 35; i++) paid += payLoanYear(loan, 0, 40).payment;
    expect(loan.balance).toBe(0);
    expect(paid).toBeGreaterThan(man(3000));
  });

  test("金利が高いほど年間の返済額は多い", () => {
    expect(amortizedPayment(man(3000), 0.02, 35)).toBeGreaterThan(
      amortizedPayment(man(3000), 0.005, 35),
    );
  });

  test("変動金利は政策金利が上がると返済額が増える", () => {
    const make = (): Loan => ({
      id: "v",
      kind: "mortgage",
      balance: man(3000),
      rateType: "variable",
      rate: 0.006,
      yearsLeft: 35,
    });
    expect(payLoanYear(make(), 0.03, 40).payment).toBeGreaterThan(
      payLoanYear(make(), 0.005, 40).payment,
    );
  });

  test("リボ払いは少なくとも利息と残高の1割を返す", () => {
    const loan: Loan = {
      id: "r",
      kind: "revolving",
      balance: man(100),
      rateType: "fixed",
      rate: 0.15,
      yearsLeft: 0,
      fixedPayment: man(1),
    };
    const r = payLoanYear(loan, 0, 30);
    expect(r.interest).toBe(man(15));
    expect(r.payment).toBe(man(25));
    expect(loan.balance).toBe(man(90));
  });

  test("奨学金は卒業まで返済しない", () => {
    const loan: Loan = {
      id: "s",
      kind: "scholarship",
      balance: man(320),
      rateType: "fixed",
      rate: 0.005,
      yearsLeft: 15,
      graceUntilAge: 22,
    };
    expect(payLoanYear(loan, 0, 20).payment).toBe(0);
    expect(payLoanYear(loan, 0, 22).payment).toBeGreaterThan(0);
  });
});

describe("市場", () => {
  test("同じ種からは同じ市場になる", () => {
    expect(generateMarketPath(5, { years: 30 })).toEqual(generateMarketPath(5, { years: 30 }));
  });

  test("長期では全世界株の年平均（幾何平均）が預金を上回り、危機も起きる", () => {
    let logSum = 0;
    let depositLog = 0;
    let crises = 0;
    let n = 0;
    for (let seed = 1; seed <= 100; seed++) {
      for (const y of generateMarketPath(seed, { years: 50 })) {
        logSum += Math.log(1 + y.returns.worldIndex);
        depositLog += Math.log(1 + y.returns.deposit);
        if (y.regime === "crisis") crises++;
        n++;
      }
    }
    const geometric = Math.exp(logSum / n) - 1;
    expect(geometric).toBeGreaterThan(0.03);
    expect(geometric).toBeLessThan(0.08);
    expect(geometric).toBeGreaterThan(Math.exp(depositLog / n) - 1);
    // 50年に数回は危機が起きる
    expect(crises / 100).toBeGreaterThan(1);
    expect(crises / 100).toBeLessThan(6);
  });

  test("値はすべて有限で、価格が-100%を下回らない", () => {
    for (const y of generateMarketPath(99, { years: 80 })) {
      for (const r of Object.values(y.returns)) {
        expect(Number.isFinite(r)).toBe(true);
        expect(r).toBeGreaterThan(-1);
      }
      expect(y.priceIndex).toBeGreaterThan(0);
    }
  });
});
