import { expect, test } from "bun:test";
import {
  applyAction,
  availableChoices,
  basicPension,
  COSTS,
  catchUpPensionMonths,
  createGame,
  createPlayer,
  currentMarket,
  deferredPensionCost,
  eligibleEvents,
  estimatePension,
  eventContext,
  finalResult,
  GameError,
  type GameState,
  man,
  pensionIndexation,
  pensionStartRatio,
  qualifiesForDisabilityPension,
  Rng,
  RULES_2026,
  recomputeGross,
  settleYear,
  takeHomePay,
  yen,
} from "../src/index";

const rules = RULES_2026;

function gameAt(startAge = 18, education: "highSchool" | "university" = "highSchool"): GameState {
  return createGame({ seed: 8, startAge }, [{ id: "a", name: "A", jobId: "office", education }]);
}

function player(game: GameState) {
  const p = game.players[0];
  if (!p) throw new Error("プレイヤーがいません");
  return p;
}

function settle(game: GameState, years = 1): GameState {
  let next = game;
  for (let i = 0; i < years; i++) next = applyAction(next, { type: "endYear" });
  return next;
}

function plan(game: GameState, pensionStartAge: number): GameState {
  return applyAction(game, { type: "setPlan", playerId: "a", plan: { pensionStartAge } });
}

function pensioner(game: GameState): GameState {
  const p = player(game);
  p.career.status = "retired";
  p.career.pensionPaidMonths = 480;
  return game;
}

function settlementIncome(game: GameState): number {
  const report = player(game).history.at(-1);
  if (!report) throw new Error("決算がありません");
  return report.income;
}

test("受け取り開始年齢ごとの年金の割合", () => {
  for (const [age, ratio] of [
    [60, 0.76],
    [65, 1],
    [66, 1.084],
    [70, 1.42],
    [75, 1.84],
    [76, 1.84],
  ] as const) {
    expect(pensionStartRatio(age, rules)).toBe(ratio);
  }
});

test("高卒の会社員は20〜59歳で480か月納め、厚生年金はその前後も積み上がる", () => {
  const before = settle(gameAt(), 2);
  expect(player(before).career.pensionPaidMonths).toBe(0);
  expect(player(before).career.employeeMonths).toBe(24);
  const after = settle(before, 41);
  expect(player(after).career.pensionPaidMonths).toBe(480);
  expect(player(after).career.employeeMonths).toBe(43 * 12);
});

test("60歳前の退職後は基礎年金の保険料が未納になる", () => {
  const game = gameAt(59);
  player(game).career.status = "retired";
  const { career } = player(settle(game, 2));
  expect(career.pensionPaidMonths).toBe(0);
  expect(career.pensionUnpaidMonths).toBe(12);
  expect(career.lastUnpaidAge).toBe(59);
});

test("大学4年間のうち20歳からの24か月は猶予になり、追納しないと基礎年金が満額に届かない", () => {
  const { career } = player(settle(gameAt(18, "university"), 42));
  expect(career.pensionDeferredAges).toEqual([20, 21]);
  expect(career.pensionPaidMonths).toBe(456);
  expect(career.pensionUnpaidMonths).toBe(0);
  expect(basicPension(career.pensionPaidMonths, rules)).toBeLessThan(rules.pension.basicFull);
});

test("学生が申請を放置した年は未納になり、元の状態は変わらない", () => {
  const game = settle(gameAt(18, "university"), 2);
  game.pending["a"] = { eventId: "student-pension", square: "risk" };
  const original = structuredClone(game);
  const next = applyAction(game, { type: "choose", playerId: "a", choiceId: "ignore" });
  expect(game).toEqual(original);
  expect(player(next).career.studentPension).toBe("unpaid");
  const { career } = player(settle(next, 2));
  expect(career.pensionUnpaidMonths).toBe(24);
  expect(career.pensionDeferredAges).toEqual([]);
  expect(career.lastUnpaidAge).toBe(21);
});

test("現金が足りる場合に追納でき、納付済みの月数と年金額が増える", () => {
  const game = settle(gameAt(18, "university"), 5);
  game.pending["a"] = { eventId: "pension-catch-up", square: "risk" };
  const p = player(game);
  const cost = deferredPensionCost(p, rules, currentMarket(game).priceIndex);
  p.cash = cost - 1;
  expect(availableChoices(game, "a").map((choice) => choice.id)).toEqual(["wait"]);
  p.cash = cost;
  expect(availableChoices(game, "a").map((choice) => choice.id)).toEqual(["pay", "wait"]);
  const original = structuredClone(game);
  const next = applyAction(game, { type: "choose", playerId: "a", choiceId: "pay" });
  const paid = player(next);
  expect(game).toEqual(original);
  expect(paid.cash).toBe(0);
  expect(paid.career.pensionPaidMonths).toBe(p.career.pensionPaidMonths + 24);
  expect(paid.career.pensionDeferredAges).toEqual([]);
  expect(estimatePension(paid, rules, 65)).toBeGreaterThan(estimatePension(p, rules, 65));
  expect(next.resolved.at(-1)?.notes[0]).toContain("年金が1年に約");
});

test("医師は30歳でも21〜23歳の分を追納でき、33歳では候補から外れる", () => {
  const game = settle(createGame({ seed: 8 }, [{ id: "a", name: "A", jobId: "doctor" }]), 12);
  const p = player(game);
  expect(p.age).toBe(30);
  expect(p.career.pensionDeferredAges).toEqual([20, 21, 22, 23]);
  const catchUpAvailable = (state: GameState) =>
    eligibleEvents(player(state), "risk", eventContext(state), "thirties").some(
      (event) => event.id === "pension-catch-up",
    );
  expect(catchUpAvailable(game)).toBe(true);
  expect(catchUpAvailable(settle(game, 2))).toBe(true);
  expect(catchUpAvailable(settle(game, 3))).toBe(false);

  currentMarket(game).priceIndex = 2;
  p.cash = rules.selfEmployed.nationalPensionAnnual * 3 * 2;
  game.pending["a"] = { eventId: "pension-catch-up", square: "risk" };
  const next = applyAction(game, { type: "choose", playerId: "a", choiceId: "pay" });
  const paid = player(next);
  expect(paid.cash).toBe(0);
  expect(paid.career.pensionPaidMonths).toBe(p.career.pensionPaidMonths + 36);
  expect(paid.career.pensionDeferredAges).toEqual([20]);
  const increase =
    basicPension(p.career.pensionPaidMonths + 36, rules) -
    basicPension(p.career.pensionPaidMonths, rules);
  expect(next.resolved.at(-1)?.notes[0]).toContain(
    `年金が1年に約${yen(increase * 1.8).toLocaleString("ja-JP")}円増える（今の物価、税や保険料を引く前）`,
  );
});

test("大学4年卒は29歳で20歳と21歳の分、30歳では21歳の分だけを追納できる", () => {
  const age29 = settle(gameAt(18, "university"), 11);
  const age30 = settle(age29);
  expect(player(age29).career.pensionDeferredAges).toEqual([20, 21]);
  expect(catchUpPensionMonths(player(age29), rules)).toBe(24);
  expect(catchUpPensionMonths(player(age30), rules)).toBe(12);
  expect(deferredPensionCost(player(age30), rules, 1)).toBe(
    rules.selfEmployed.nationalPensionAnnual,
  );
});

test("早く始めるとその年に入るが、その後の計画変更で率は変わらない", () => {
  const game = pensioner(gameAt(60));
  const early = settle(plan(game, 60));
  expect(settlementIncome(settle(game))).toBe(0);
  expect(settlementIncome(early)).toBe(
    estimatePension(player(early), rules, 60, currentMarket(game).priceIndex),
  );
  expect(player(early).career.pensionStartedAt).toBe(60);
  expect(player(early).history.at(-1)?.notes).toContain(
    "年金の受け取りを始めた（65歳から受け取る場合の76%）",
  );
  const next = settle(plan(early, 75));
  expect(player(next).career.pensionStartedAt).toBe(60);
  expect(settlementIncome(next)).toBe(
    estimatePension(player(next), rules, 60, currentMarket(early).priceIndex),
  );
  expect(finalResult(next, player(next)).realPensionAnnual).toBe(
    yen(settlementIncome(next) / currentMarket(early).priceIndex),
  );
});

test("65歳を過ぎてから始めると実際に始めた年齢の割合で増える", () => {
  const game = pensioner(gameAt(65));
  const delayed = settle(plan(game, 66));
  expect(settlementIncome(delayed)).toBe(0);
  expect(finalResult(delayed, player(delayed)).realPensionAnnual).toBe(
    yen(
      estimatePension(player(delayed), rules, 66, currentMarket(game).priceIndex) /
        currentMarket(game).priceIndex,
    ),
  );
  const normal = settle(game, 2);
  const late = settle(delayed);
  expect(player(late).career.pensionStartedAt).toBe(66);
  expect(settlementIncome(late)).toBeGreaterThan(settlementIncome(normal));
  expect(settlementIncome(late)).toBeCloseTo(settlementIncome(normal) * 1.084, -1);
  const startsNow = settle(pensioner(gameAt(66)));
  expect(player(startsNow).career.pensionStartedAt).toBe(66);
});

test("物価指数が2なら、実質の年金年額は物価を渡さない見込みの約90%になる", () => {
  const game = pensioner(gameAt(65));
  currentMarket(game).priceIndex = 2;
  const baseline = estimatePension(player(game), rules, 65);
  expect(finalResult(game, player(game)).realPensionAnnual).toBe(baseline);
  const next = settle(game);
  const realPension = finalResult(next, player(next)).realPensionAnnual;
  expect(realPension).toBe(yen(settlementIncome(next) / 2));
  expect(realPension).toBeCloseTo(baseline * 0.9, -1);
});

test("配偶者には64歳まで給料、65歳からは基礎年金と働いた分の厚生年金が入る", () => {
  const single = pensioner(gameAt(64));
  const married = structuredClone(single);
  const employed = structuredClone(single);
  player(married).family.married = true;
  player(employed).family = { married: true, spouseGross: man(300), childAges: [] };
  expect(settlementIncome(settle(married))).toBe(0);
  const price64 = currentMarket(employed).priceIndex;
  expect(settlementIncome(settle(employed))).toBe(
    takeHomePay(yen(man(300) * price64), 64, rules).takeHome,
  );
  const price65 = currentMarket(settle(single)).priceIndex;
  const index = pensionIndexation(price65) * rules.pension.netRatio;
  const single65 = settlementIncome(settle(single, 2));
  expect(settlementIncome(settle(married, 2)) - single65).toBe(
    yen(rules.pension.basicFull * index),
  );
  const years = COSTS.spouseWork.endAge - COSTS.spouseWork.startAge;
  const earnings = yen(man(300) * years * rules.pension.earningsRelatedRate);
  expect(settlementIncome(settle(employed, 2)) - single65).toBe(
    yen((rules.pension.basicFull + earnings) * index),
  );
});

test("物価と名目年収が同じ割合で変わっても、年金に物価上昇を二重に数えない", () => {
  const normal = createPlayer({ id: "a", name: "A", jobId: "office", startAge: 60 });
  const expensive = structuredClone(normal);
  normal.plan.pensionStartAge = 60;
  expensive.plan.pensionStartAge = 60;
  expensive.career.wageIndex = 2;
  recomputeGross(expensive);
  const market = { ...currentMarket(gameAt(60)), regime: "normal" as const };
  const run = (p: typeof normal, priceIndex: number) =>
    settleYear(p, { yearIndex: 0, market: { ...market, priceIndex }, rules, rng: new Rng(9) });
  run(normal, 1);
  run(expensive, 2);
  expect(expensive.career.earningsTotal).toBe(normal.career.earningsTotal);
  expect(expensive.career.earningsTotal).toBeGreaterThan(0);
  expect(estimatePension(expensive, rules, 60)).toBe(estimatePension(normal, rules, 60));
  expect(estimatePension(expensive, rules, 60, 2)).toBeCloseTo(
    estimatePension(normal, rules, 60, 1) * 1.8,
    -1,
  );

  const high = structuredClone(normal);
  high.career.earningsTotal = 0;
  high.career.personal = 100;
  recomputeGross(high);
  run(high, 2);
  expect(high.career.earningsTotal).toBe(yen(rules.socialInsurance.annualCap / 2));
});

test("学生納付特例の申請と未納で障害年金の要件が変わる", () => {
  const first = settle(gameAt(18, "university"), 2);
  first.pending["a"] = { eventId: "student-pension", square: "risk" };
  const applied = applyAction(first, { type: "choose", playerId: "a", choiceId: "apply" });
  const ignored = applyAction(first, { type: "choose", playerId: "a", choiceId: "ignore" });
  expect(qualifiesForDisabilityPension(player(applied), rules)).toBe(true);
  expect(qualifiesForDisabilityPension(player(ignored), rules)).toBe(false);
  expect(qualifiesForDisabilityPension(player(settle(ignored, 1)), rules)).toBe(false);
  expect(qualifiesForDisabilityPension(player(settle(ignored, 2)), rules)).toBe(false);
  expect(qualifiesForDisabilityPension(player(settle(ignored, 3)), rules)).toBe(true);

  for (const [game, eligible] of [
    [applied, true],
    [ignored, false],
  ] as const) {
    game.pending["a"] = { eventId: "serious-injury", square: "risk" };
    const original = structuredClone(game);
    const next = applyAction(game, { type: "choose", playerId: "a", choiceId: "claim" });
    const savings = applyAction(game, { type: "choose", playerId: "a", choiceId: "savings" });
    expect(game).toEqual(original);
    const p = player(next);
    expect(p.happiness).toBe(player(savings).happiness);
    expect(p.streams.find((stream) => stream.id === "injury-care")?.amount).toBe(-man(80));
    expect(p.streams.find((stream) => stream.id === "disability-pension")?.amount).toBe(
      eligible ? rules.pension.disabilityGrade2 : undefined,
    );
    if (!eligible)
      expect(next.resolved.at(-1)?.notes).toContain(
        "保険料の未納があり、障害年金を受け取れなかった",
      );
  }
});

test("直近に未納でも、納付と猶予が合わせて3分の2あれば障害年金の要件を満たす", () => {
  const p = player(gameAt(23));
  p.career.pensionPaidMonths = 12;
  p.career.pensionDeferredAges = [21];
  p.career.pensionUnpaidMonths = 12;
  p.career.lastUnpaidAge = 22;
  expect(qualifiesForDisabilityPension(p, rules)).toBe(true);
});

test("定期便の見込み額は年金の記録やお金を変えない", () => {
  const game = settle(gameAt(), 10);
  game.pending["a"] = { eventId: "pension-statement", square: "career" };
  const next = applyAction(game, { type: "choose", playerId: "a", choiceId: "check" });
  expect(player(next).career).toEqual(player(game).career);
  expect(player(next).cash).toBe(player(game).cash);
  expect(next.resolved.at(-1)?.notes[0]).toMatch(
    /これまでの記録だと、65歳からの年金は1年に約.+万円（今の物価）/,
  );
});

test("計画で指定できる年金の開始年齢は60〜75歳の整数", () => {
  const game = gameAt();
  for (const age of [59, 76, 65.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(() => plan(game, age)).toThrow(GameError);
  }
  expect(player(plan(game, 60)).plan.pensionStartAge).toBe(60);
  expect(player(plan(game, 75)).plan.pensionStartAge).toBe(75);
});
