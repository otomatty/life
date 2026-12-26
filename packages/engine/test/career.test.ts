import { describe, expect, test } from "bun:test";
import {
  annualExpenses,
  applyAction,
  breakthroughChance,
  checkJobChange,
  createGame,
  createPlayer,
  currentMarket,
  effectiveProbability,
  estimateEffects,
  expToNext,
  findEvent,
  type GameState,
  gainExp,
  hasEmergencyFund,
  JOB_LIST,
  JOBS,
  jobById,
  MAN,
  man,
  Rng,
  RULES_2026,
  rulesOf,
  setJob,
  takeHomePay,
  takeHomeSelfEmployed,
} from "../src/index";

function newGame(jobId: string, seed = 1, endAge = 60): GameState {
  return createGame({ seed, endAge }, [{ id: "a", name: "A", jobId }]);
}

function advance(game: GameState, years: number): GameState {
  let g = game;
  for (let i = 0; i < years; i++) g = applyAction(g, { type: "endYear" });
  return g;
}

const player = (g: GameState) => {
  const p = g.players[0];
  if (!p) throw new Error("プレイヤーがいません");
  return p;
};

describe("職業の定義", () => {
  test("IDが重複せず、20種類以上ある", () => {
    const ids = JOB_LIST.map((j) => j.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(20);
  });

  test("どの職業も、レベルが上がるほど年収が上がる", () => {
    for (const job of JOB_LIST) {
      expect(job.levels.length).toBe(6);
      for (let i = 1; i < job.levels.length; i++) {
        expect(job.levels[i]?.gross ?? 0).toBeGreaterThan(job.levels[i - 1]?.gross ?? 0);
      }
      expect(job.description.length).toBeGreaterThan(10);
      if (job.exit) expect(JOBS[job.exit.to]).toBeDefined();
    }
  });

  test("ハイリスクの職業は、壁があり、上のレベルほど越えにくい", () => {
    const risky = JOB_LIST.filter((j) => j.risk === "high");
    expect(risky.length).toBeGreaterThanOrEqual(5);
    for (const job of risky) {
      expect(job.breakthrough).toBeLessThan(1);
      expect(breakthroughChance(job, 5)).toBeLessThan(breakthroughChance(job, 1));
      // 当たれば大きい：最高レベルの年収は会社員の部長より高い
      expect(job.levels[5].gross).toBeGreaterThan(jobById("office").levels[5].gross);
    }
    expect(breakthroughChance(jobById("office"), 5)).toBe(1);
  });
});

describe("進路", () => {
  test("職業に必要な学歴と勉強の年数だけ、学生の期間がある", () => {
    const doctor = createPlayer({ id: "d", name: "D", jobId: "doctor" });
    expect(doctor.career.education).toBe("university");
    expect(doctor.career.graduateAge).toBe(24);
    expect(doctor.career.status).toBe("student");
    const retail = createPlayer({ id: "r", name: "R", jobId: "retail" });
    expect(retail.career.status).toBe("employed");
  });

  test("学歴が足りない指定は、必要な学歴に引き上げられる", () => {
    const p = createPlayer({ id: "t", name: "T", jobId: "teacher", education: "highSchool" });
    expect(p.career.education).toBe("university");
  });

  test("会社員は、学歴が高いほど初任給が高い", () => {
    const hs = createPlayer({ id: "a", name: "A", jobId: "office", education: "highSchool" });
    const univ = createPlayer({ id: "b", name: "B", jobId: "office", education: "university" });
    expect(univ.career.gross).toBeGreaterThan(hs.career.gross);
  });

  test("存在しない職業ではゲームを始められない", () => {
    expect(() => newGame("ninja")).toThrow();
  });

  test("在学中に足りないお金は、リボ払いではなく奨学金になる", () => {
    const g = advance(newGame("doctor"), 5);
    const p = player(g);
    expect(p.loans.some((l) => l.kind === "scholarship")).toBe(true);
    expect(p.loans.some((l) => l.kind === "revolving")).toBe(false);
  });
});

describe("レベルアップ", () => {
  test("働くと経験値がたまり、3年でレベル2になる", () => {
    let g = newGame("retail");
    g = advance(g, 2);
    expect(player(g).career.level).toBe(1);
    g = advance(g, 1);
    expect(player(g).career.level).toBe(2);
    expect(
      player(g)
        .history.at(-1)
        ?.notes.some((n) => n.includes("レベルアップ")),
    ).toBe(true);
  });

  test("レベルが上がると年収が上がる", () => {
    const before = player(newGame("retail")).career.gross;
    const after = player(advance(newGame("retail"), 3)).career.gross;
    expect(after).toBeGreaterThan(before * 1.1);
  });

  test("学びに投資すると、早くレベルが上がる", () => {
    let g = newGame("retail");
    g = applyAction(g, { type: "setPlan", playerId: "a", plan: { study: "serious" } });
    g = advance(g, 2);
    expect(player(g).career.level).toBe(2);
    expect(player(g).history[0]?.expenses ?? 0).toBeGreaterThan(
      player(advance(newGame("retail"), 1)).history[0]?.expenses ?? 0,
    );
  });

  test("壁のある職業は、レベルアップに失敗すると経験値がなくなる", () => {
    const p = createPlayer({ id: "f", name: "F", jobId: "founder" });
    const notes: string[] = [];
    let failed = false;
    const rng = new Rng(3);
    for (let i = 0; i < 40 && !failed; i++) {
      const levelBefore = p.career.level;
      gainExp(p, expToNext(p.career.level), rng, notes);
      if (p.career.level === levelBefore && p.career.level < 6) {
        failed = true;
        expect(p.career.exp).toBe(0);
      }
    }
    expect(failed).toBe(true);
  });

  test("スポーツ選手は34歳で引退し、次の仕事に移る", () => {
    const g = advance(newGame("athlete", 2), 18);
    const p = player(g);
    expect(p.age).toBe(36);
    expect(p.career.jobId).toBe("instructor");
    expect(p.career.status).toBe("employed");
  });
});

describe("転職", () => {
  test("3年に1回まで。同じ分野ならレベルは1つ下がるだけ", () => {
    let g = advance(newGame("office"), 1);
    expect(() => applyAction(g, { type: "changeJob", playerId: "a", jobId: "sales" })).toThrow();
    g = advance(g, 7);
    const before = player(g).career.level;
    expect(before).toBeGreaterThanOrEqual(3);
    g = applyAction(g, { type: "changeJob", playerId: "a", jobId: "sales" });
    expect(player(g).career.jobId).toBe("sales");
    expect(player(g).career.level).toBe(before - 1);
    expect(() => applyAction(g, { type: "changeJob", playerId: "a", jobId: "office" })).toThrow();
  });

  test("別の分野への転職は、およそ半分のレベルからやり直す。費用もかかる", () => {
    const g = advance(newGame("office"), 8);
    const p = player(g);
    const check = checkJobChange(p, "shopOwner", currentMarket(g).priceIndex);
    expect(check.level).toBe(Math.ceil(p.career.level / 2));
    expect(check.cost).toBeGreaterThanOrEqual(man(500));
  });

  test("資格がいる職業には、途中からは就けない", () => {
    const g = advance(newGame("office"), 8);
    const check = checkJobChange(player(g), "doctor", 1);
    expect(check.ok).toBe(false);
  });

  test("自営業に変わると定年がなくなり、厚生年金は増えなくなる", () => {
    let g = advance(newGame("retail"), 5);
    const monthsBefore = player(g).career.employeeMonths;
    const p = structuredClone(player(g));
    setJob(p, "freelancer", 2);
    expect(p.career.retireAge).toBeGreaterThan(70);
    g = { ...g, players: [p] };
    g = advance(g, 3);
    expect(player(g).career.employeeMonths).toBe(monthsBefore);
  });
});

describe("自営業の手取り", () => {
  test("同じ年収なら、会社員と大きくは変わらない範囲に収まる", () => {
    for (const income of [200, 400, 800, 1500, 4000]) {
      const self = takeHomeSelfEmployed(man(income), 35, RULES_2026);
      const employee = takeHomePay(man(income), 35, RULES_2026);
      expect(self.takeHome).toBeGreaterThan(0);
      expect(self.takeHome / employee.takeHome).toBeGreaterThan(0.8);
      expect(self.takeHome / employee.takeHome).toBeLessThan(1.2);
    }
  });

  test("60歳からは国民年金の保険料がかからない", () => {
    const at59 = takeHomeSelfEmployed(man(400), 59, RULES_2026);
    const at60 = takeHomeSelfEmployed(man(400), 60, RULES_2026);
    expect(at60.socialInsurance).toBeLessThan(at59.socialInsurance);
  });
});

describe("状況で変わる成功の見込み", () => {
  test("レベル・蓄え・景気で確率が変わり、範囲は2%〜95%", () => {
    const g = newGame("office");
    const p = structuredClone(player(g));
    const odds = { perLevel: 0.1, news: { boom: -0.2, crisis: 0.2 } } as const;
    const market = currentMarket(g);
    const price = market.priceIndex;
    expect(effectiveProbability(p, null, price, 0.3, odds)).toBeCloseTo(0.3);
    p.career.level = 4;
    expect(effectiveProbability(p, null, price, 0.3, odds)).toBeCloseTo(0.6);
    expect(effectiveProbability(p, { ...market, regime: "boom" }, price, 0.3, odds)).toBeCloseTo(
      0.4,
    );
    expect(effectiveProbability(p, { ...market, regime: "crisis" }, price, 0.9, odds)).toBe(0.95);
    p.career.level = 1;
    expect(effectiveProbability(p, { ...market, regime: "boom" }, price, 0.1, odds)).toBe(0.02);
  });

  test("物価が2倍だと、同じ現金・預金では蓄えなしになり、確率の上乗せも外れる", () => {
    const p = structuredClone(player(newGame("office")));
    const half = annualExpenses(p, 1) / 2;
    p.cash = half / 2;
    p.portfolio.deposit = half / 2;
    const odds = { buffer: 0.1 } as const;

    expect(hasEmergencyFund(p, 1)).toBe(true);
    expect(hasEmergencyFund(p, 2)).toBe(false);
    expect(effectiveProbability(p, null, 1, 0.3, odds)).toBeCloseTo(0.4);
    expect(effectiveProbability(p, null, 2, 0.3, odds)).toBeCloseTo(0.3);

    p.cash *= 2;
    p.portfolio.deposit *= 2;
    expect(hasEmergencyFund(p, 2)).toBe(true);
    expect(effectiveProbability(p, null, 2, 0.3, odds)).toBeCloseTo(0.4);
  });

  test("暗号資産は、ブームの後は不利で、冷え込んだ後は有利と見積もられる", () => {
    const g = newGame("office");
    const p = structuredClone(player(g));
    p.cash = man(300);
    const event = findEvent("crypto-boom");
    const choice = event?.choices.find((c) => c.id === "middle");
    if (!choice) throw new Error("選択肢がありません");
    const market = currentMarket(g);
    const estimate = (regime: "boom" | "crisis") =>
      estimateEffects(p, choice.effects, {
        market,
        news: { ...market, regime },
        rules: rulesOf(g),
        happinessValue: 8 * MAN,
      });
    expect(estimate("boom").expected).toBeLessThan(0);
    expect(estimate("crisis").expected).toBeGreaterThan(0);
    expect(estimate("boom").worst).toBeLessThan(0);
  });

  test("経験を積んでからの起業の方が、見込みが高い", () => {
    const g = newGame("office");
    const p = structuredClone(player(g));
    p.cash = man(1000);
    const choice = findEvent("startup")?.choices.find((c) => c.id === "all-in");
    if (!choice) throw new Error("選択肢がありません");
    const ctx = {
      market: currentMarket(g),
      news: null,
      rules: rulesOf(g),
      happinessValue: 8 * MAN,
    };
    const junior = estimateEffects(p, choice.effects, ctx).expected;
    p.career.level = 5;
    const senior = estimateEffects(p, choice.effects, ctx).expected;
    expect(senior).toBeGreaterThan(junior);
  });
});
