import { describe, expect, test } from "bun:test";
import {
  ALL_EVENTS,
  addFlag,
  addLoan,
  annualExpenses,
  applyAction,
  applyEffects,
  availableChoices,
  BASE_HAPPINESS,
  createGame,
  createPlayer,
  currentMarket,
  type Effect,
  effectiveProbability,
  eligibleEvents,
  eventContext,
  finalResult,
  findEvent,
  findJob,
  GameError,
  type GameState,
  HAPPINESS_FACTORS,
  happinessTotals,
  investmentProfit,
  JOB_LIST,
  MAX_JOB_LEVEL,
  man,
  nisaRoom,
  playerAtOdds,
  playGame,
  REGIMES,
  Rng,
  RULES_2026,
  SQUARE_KINDS,
  STAGES,
  STRATEGIES,
  scoreBreakdown,
  setJob,
  stageOf,
} from "../src/index";
import { jobHappinessWeight } from "../src/year";

function newGame(seed = 1): GameState {
  return createGame({ seed, endAge: 30 }, [{ id: "a", name: "A", education: "highSchool" }]);
}

describe("イベントの定義", () => {
  test("IDが重複していない", () => {
    const ids = ALL_EVENTS.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("医師のマンション投資の電話は一度だけ起きる", () => {
    const player = createPlayer({ id: "a", name: "A", jobId: "doctor" });
    player.age = 35;
    player.career.status = "employed";
    const context = eventContext(newGame());
    const stage = stageOf(player.age);
    const eventId = "doctor-condo-call";

    expect(eligibleEvents(player, "trap", context, stage).map((e) => e.id)).toContain(eventId);
    addFlag(player, `event:${eventId}`);
    expect(eligibleEvents(player, "trap", context, stage).map((e) => e.id)).not.toContain(eventId);
  });

  test("すべてのイベントに解説付きの選択肢がある", () => {
    for (const e of ALL_EVENTS) {
      expect(e.choices.length).toBeGreaterThan(0);
      expect(e.stages.length).toBeGreaterThan(0);
      for (const c of e.choices) {
        expect(c.lesson.length).toBeGreaterThan(10);
        expect(c.tags.length).toBeGreaterThan(0);
      }
      const choiceIds = e.choices.map((c) => c.id);
      expect(new Set(choiceIds).size).toBe(choiceIds.length);
    }
  });

  test("一般イベントを除き、選択肢は2つ以上ある", () => {
    const tooFew = ALL_EVENTS.filter((e) => e.weight > 1 && e.choices.length < 2).map((e) => e.id);
    expect(tooFew).toEqual([]);
  });

  test("どの年代のどのマスにも、条件なしで起きるイベントが1つ以上ある", () => {
    for (const stage of STAGES) {
      for (const square of SQUARE_KINDS) {
        const found = ALL_EVENTS.some(
          (e) => e.square === square && e.stages.includes(stage) && !e.condition && !e.once,
        );
        expect(`${stage}/${square}:${found}`).toBe(`${stage}/${square}:true`);
      }
    }
  });

  test("効果が指している職業は存在し、確率は0〜1の範囲にある", () => {
    const visit = (effects: readonly Effect[]): void => {
      for (const e of effects) {
        if (e.type === "job") expect(findJob(e.jobId)?.id).toBe(e.jobId);
        if (e.type === "chance") {
          expect(e.probability).toBeGreaterThan(0);
          expect(e.probability).toBeLessThanOrEqual(1);
          visit(e.success);
          visit(e.failure);
        }
        if (e.type === "speculate") {
          expect(e.winProbability).toBeGreaterThan(0);
          expect(e.winProbability).toBeLessThan(1);
        }
      }
    };
    for (const e of ALL_EVENTS) for (const c of e.choices) visit(c.effects);
  });

  test("イベントは150種類以上あり、どのマスにも10種類以上ある", () => {
    expect(ALL_EVENTS.length).toBeGreaterThanOrEqual(150);
    for (const square of SQUARE_KINDS) {
      expect(ALL_EVENTS.filter((e) => e.square === square).length).toBeGreaterThanOrEqual(10);
    }
  });

  test("詐欺のイベントには、だまされない選択肢がある", () => {
    for (const e of ALL_EVENTS.filter((x) => x.topic === "fraud")) {
      expect(e.choices.some((c) => c.tags.includes("prudent"))).toBe(true);
    }
  });

  test("どの職業にも、その職業らしいイベントが4個以上ある", () => {
    const ctx = eventContext(newGame());
    const contexts = [
      ctx,
      ...REGIMES.map((regime) => ({ ...ctx, news: { ...ctx.market, regime } })),
    ];
    const counts = new Map(JOB_LIST.map((job) => [job.id, 0]));
    const jobsByEvent = new Map(
      ALL_EVENTS.filter((e) => e.condition).map((e) => [e, new Set<string>()]),
    );
    const situations = contexts.flatMap((context) =>
      [0, man(1000)].flatMap((cash) =>
        [[], ["has-car"]].map((flags) => ({ context, cash, flags })),
      ),
    );

    for (const job of JOB_LIST) {
      const p = createPlayer({ id: "a", name: "A", jobId: job.id });
      p.career.status = "employed";
      for (let level = 1; level <= MAX_JOB_LEVEL; level++) {
        setJob(p, job.id, level);
        for (const age of [18, 22, 25, 35, 50, 64, 65]) {
          if (age < p.career.graduateAge || age >= p.career.retireAge) continue;
          p.age = age;
          const stage = stageOf(age);
          for (const { context, cash, flags } of situations) {
            p.cash = cash;
            p.flags = flags;
            for (const [event, jobs] of jobsByEvent) {
              if (
                !jobs.has(job.id) &&
                event.stages.includes(stage) &&
                event.condition?.(p, context)
              ) {
                jobs.add(job.id);
              }
            }
          }
        }
      }
    }

    for (const jobs of jobsByEvent.values()) {
      if (jobs.size > 8) continue;
      for (const job of jobs) counts.set(job, (counts.get(job) ?? 0) + 1);
    }
    const tooFew = [...counts].filter(([, count]) => count < 4);
    expect(tooFew).toEqual([]);
  });
});

describe("ゲームの進行", () => {
  test("操作しても元の状態は変わらない", () => {
    const game = newGame();
    const before = JSON.stringify(game);
    applyAction(game, { type: "setPlan", playerId: "a", plan: { monthlyInvest: man(1) } });
    applyAction(game, { type: "endYear" });
    expect(JSON.stringify(game)).toBe(before);
  });

  test("同じ操作の列からは同じ結果になる", () => {
    const run = (): GameState => {
      let g = newGame(9);
      for (let i = 0; i < 5; i++) {
        g = applyAction(g, { type: "land", playerId: "a", square: "life" });
        const pending = g.pending["a"];
        if (pending) {
          const choice = findEvent(pending.eventId)?.choices[0];
          if (choice) g = applyAction(g, { type: "choose", playerId: "a", choiceId: choice.id });
        }
        g = applyAction(g, { type: "endYear" });
      }
      return g;
    };
    expect(JSON.stringify(run())).toBe(JSON.stringify(run()));
  });

  test("イベントを選ぶまで年を終えられない", () => {
    let g = newGame(3);
    g = applyAction(g, { type: "land", playerId: "a", square: "trap" });
    expect(g.pending["a"]).not.toBeNull();
    expect(() => applyAction(g, { type: "endYear" })).toThrow();
  });

  test("一生に一度のイベントは二度起きない", () => {
    let g = newGame(4);
    let count = 0;
    for (let i = 0; i < 40; i++) {
      g = applyAction(g, { type: "land", playerId: "a", square: "life" });
      const pending = g.pending["a"];
      if (!pending) continue;
      if (pending.eventId === "first-credit-card") count++;
      const choice = findEvent(pending.eventId)?.choices.at(-1);
      if (choice) g = applyAction(g, { type: "choose", playerId: "a", choiceId: choice.id });
    }
    expect(count).toBeLessThanOrEqual(1);
  });

  test("保存して読み込んでも同じ状態（JSONで往復できる）", () => {
    const g = playGame(5, [{ id: "s", strategy: "steady" }], 40);
    const restored = JSON.parse(JSON.stringify(g)) as GameState;
    expect(restored).toEqual(g);
  });

  test("終了年齢まで進むとゲームが終わる", () => {
    const g = playGame(6, [{ id: "s", strategy: "steady" }], 30);
    expect(g.finished).toBe(true);
    expect(g.players[0]?.history.length).toBe(30 - 18 + 1);
    expect(() => applyAction(g, { type: "endYear" })).toThrow();
  });

  test("年末の報告に不正な数値が入らない", () => {
    for (const strategy of Object.keys(STRATEGIES)) {
      const g = playGame(11, [{ id: "x", strategy }]);
      for (const r of g.players[0]?.history ?? []) {
        for (const value of [r.income, r.expenses, r.netWorth, r.realNetWorth, r.cash]) {
          expect(Number.isInteger(value)).toBe(true);
        }
        expect(r.cash).toBeGreaterThanOrEqual(0);
        expect(r.happiness).toBeGreaterThanOrEqual(0);
        expect(r.happiness).toBeLessThanOrEqual(100);
      }
    }
  });

  test("複数人で同じ市場を体験する", () => {
    const g = playGame(12, [
      { id: "a", strategy: "steady" },
      { id: "b", strategy: "cashOnly" },
    ]);
    const a = g.players.find((p) => p.id === "a");
    const b = g.players.find((p) => p.id === "b");
    expect(a?.history.map((r) => r.regime)).toEqual(b?.history.map((r) => r.regime) ?? []);
    if (!a) throw new Error("プレイヤーAがいません");
    expect(finalResult(g, a).score).toBeGreaterThan(0);
  });

  test("年が変わると、計画の時点でNISAの年間枠が全部戻る", () => {
    let g = newGame(31);
    const p = g.players[0];
    if (!p) throw new Error("プレイヤーがいません");
    p.cash = man(200);
    p.plan.useNisa = true;
    g = { ...g, players: [p] };
    g = applyAction(g, {
      type: "trade",
      playerId: "a",
      trades: [{ side: "buy", account: "tsumitate", asset: "worldIndex", amount: man(120) }],
    });
    expect(nisaRoom(g.players[0]?.portfolio ?? p.portfolio, RULES_2026).tsumitate).toBe(0);
    g = applyAction(g, { type: "endYear" });
    expect(g.yearIndex).toBe(1);
    expect(g.finished).toBe(false);
    const room = nisaRoom(g.players[0]?.portfolio ?? p.portfolio, RULES_2026);
    expect(room.tsumitate).toBe(man(120));
    expect(room.growth).toBe(man(240));
  });

  test("前の年に売った分の生涯枠は、年が変わると戻る", () => {
    let g = newGame(32);
    const p = g.players[0];
    if (!p) throw new Error("プレイヤーがいません");
    p.cash = man(200);
    p.plan.useNisa = true;
    g = { ...g, players: [p] };
    g = applyAction(g, {
      type: "trade",
      playerId: "a",
      trades: [{ side: "buy", account: "growth", asset: "worldIndex", amount: man(100) }],
    });
    g = applyAction(g, {
      type: "trade",
      playerId: "a",
      trades: [{ side: "sell", account: "growth", asset: "worldIndex", amount: man(100) }],
    });
    const sold = g.players[0];
    if (!sold) throw new Error("プレイヤーがいません");
    expect(nisaRoom(sold.portfolio, RULES_2026).lifetime).toBe(man(1700));
    g = applyAction(g, { type: "endYear" });
    const next = g.players[0];
    if (!next) throw new Error("プレイヤーがいません");
    expect(nisaRoom(next.portfolio, RULES_2026).lifetime).toBe(man(1800));
  });

  test("点数の内訳の合計を四捨五入すると score と一致する", () => {
    const g = playGame(12, [{ id: "a", strategy: "steady" }]);
    const a = g.players.find((p) => p.id === "a");
    if (!a) throw new Error("プレイヤーAがいません");
    const breakdown = scoreBreakdown(g, a);
    const result = finalResult(g, a);
    expect(Math.round(breakdown.wealth + breakdown.happiness + breakdown.independence)).toBe(
      breakdown.score,
    );
    expect(breakdown.score).toBe(result.score);
    expect(breakdown.wealth + breakdown.happiness + breakdown.independence).toBeGreaterThan(0);
  });
});

describe("幸福度の内訳", () => {
  test("仕事の幸福度の重さは、就いた年の1から0.2に近づく", () => {
    expect(jobHappinessWeight(0)).toBe(1);
    expect(jobHappinessWeight(4)).toBeCloseTo(0.453, 3);
    expect(jobHappinessWeight(100)).toBeCloseTo(0.2, 10);
    expect(jobHappinessWeight(-1)).toBe(1);
  });

  test.each([
    ["cook", "doctor", 1],
    ["doctor", "cook", -1],
  ])(
    "仕事の効果は勤続で小さくなり、転職した年に元の重さに戻る（%s → %s）",
    (firstJob, nextJob, sign) => {
      let g = newGame();
      const p = g.players[0];
      if (!p) throw new Error("プレイヤーがいません");
      setJob(p, firstJob, 1);

      let previous = 0;
      for (let year = 0; year <= 4; year++) {
        g = applyAction(g, { type: "endYear" });
        const factor = g.players[0]?.history
          .at(-1)
          ?.happinessFactors.find(({ id }) => id === "job");
        if (!factor) throw new Error("仕事の内訳がありません");
        expect(Math.sign(factor.amount)).toBe(sign);
        if (year === 0) expect(factor.amount).toBe(sign);
        else expect(Math.abs(factor.amount)).toBeLessThan(Math.abs(previous));
        previous = factor.amount;
      }

      const current = g.players[0];
      if (!current) throw new Error("プレイヤーがいません");
      // 医師は通常の転職では選べないため、職業を変える共通処理を使う。
      setJob(current, nextJob, 1);
      const report = applyAction(g, { type: "endYear" }).players[0]?.history.at(-1);
      expect(report?.happinessFactors.find(({ id }) => id === "job")).toEqual({
        id: "job",
        amount: -sign,
      });
    },
  );

  test("仕事の効果が0なら、決算に仕事の内訳が出ない", () => {
    const report = applyAction(newGame(), { type: "endYear" }).players[0]?.history[0];
    expect(report?.happinessFactors.some(({ id }) => id === "job")).toBe(false);
  });

  test.each([1, 11, 31])("5つの方針で、毎年と一生の合計が幸福度の差に合う（種%d）", (seed) => {
    for (const strategy of Object.keys(STRATEGIES)) {
      const g = playGame(seed, [{ id: "a", strategy }]);
      const p = g.players[0];
      if (!p) throw new Error("プレイヤーがいません");
      let previous = BASE_HAPPINESS;
      expect(p.history.at(-1)?.age).toBe(70);
      for (const report of p.history) {
        const sum = report.happinessFactors.reduce((total, factor) => total + factor.amount, 0);
        expect(sum).toBeCloseTo(report.happiness - previous, 10);
        const ids = report.happinessFactors.map(({ id }) => id);
        expect(ids).toEqual(HAPPINESS_FACTORS.filter((id) => ids.includes(id)));
        expect(report.happinessFactors.every(({ amount }) => amount !== 0)).toBe(true);
        previous = report.happiness;
      }
      const totals = happinessTotals(p);
      expect(totals.every(({ amount }) => amount !== 0)).toBe(true);
      expect(totals.reduce((sum, { amount }) => sum + amount, 0)).toBeCloseTo(
        p.happiness - BASE_HAPPINESS,
        10,
      );
    }
  });

  test("年末の幸福度に小数を残し、5%戻る分も記録する", () => {
    const g = newGame();
    const p = g.players[0];
    if (!p) throw new Error("プレイヤーがいません");
    p.cash = man(500);
    p.plan.living = "comfortable";
    const report = applyAction(g, { type: "endYear" }).players[0]?.history[0];
    expect(report?.happiness).toBeCloseTo(51.9, 10);
    expect(report?.happinessFactors).toEqual([
      { id: "living", amount: 1 },
      { id: "savings", amount: 1 },
      { id: "drift", amount: -0.1 },
    ]);
  });

  test.each([
    [1, 100],
    [-1, 0],
  ])("出来事の内訳には実際に動いた分だけを入れる（方向%d、上限・下限%d）", (sign, bound) => {
    const g = newGame();
    const p = g.players[0];
    if (!p) throw new Error("プレイヤーがいません");
    const ctx = { ...eventContext(g), rng: new Rng(1) };
    applyEffects(p, [{ type: "happiness", amount: 47.5 * sign }], ctx);
    applyEffects(p, [{ type: "happiness", amount: 10 * sign }], ctx);
    expect(p.happiness).toBe(bound);
    expect(p.happinessFromEvents).toBe(bound - BASE_HAPPINESS);

    const settled = applyAction(g, { type: "endYear" }).players[0];
    expect(settled?.history[0]?.happinessFactors[0]).toEqual({
      id: "event",
      amount: bound - BASE_HAPPINESS,
    });
    expect(settled?.happinessFromEvents).toBe(0);
  });

  test("節約、学び、リボ払いの重さをそれぞれ記録する", () => {
    const g = newGame();
    const p = g.players[0];
    if (!p) throw new Error("プレイヤーがいません");
    p.plan.living = "frugal";
    p.plan.study = "serious";
    addLoan(p, {
      kind: "revolving",
      balance: man(40),
      rateType: "fixed",
      rate: 0.15,
      yearsLeft: 0,
    });
    const factors = applyAction(g, { type: "endYear" }).players[0]?.history[0]?.happinessFactors;
    expect(factors).toContainEqual({ id: "living", amount: -1 });
    expect(factors).toContainEqual({ id: "study", amount: -1 });
    expect(factors).toContainEqual({ id: "revolving", amount: -3 });
  });

  test("債務整理と切り詰めで幸福度が0を下回ると、切れた分も記録する", () => {
    const g = newGame();
    const p = g.players[0];
    if (!p) throw new Error("プレイヤーがいません");
    p.lifestyle = man(800);
    applyEffects(p, [{ type: "happiness", amount: -100 }], { ...eventContext(g), rng: new Rng(1) });
    const report = applyAction(g, { type: "endYear" }).players[0]?.history[0];
    expect(report?.happiness).toBe(0);
    expect(report?.happinessFactors).toEqual([
      { id: "event", amount: -50 },
      { id: "shortage", amount: -2 },
      { id: "restructured", amount: -15 },
      { id: "squeezed", amount: -1 },
      { id: "drift", amount: expect.closeTo(3.4, 10) },
      { id: "limit", amount: expect.closeTo(14.6, 10) },
    ]);
  });
});

describe("イベントの効果", () => {
  const ctxOf = (g: GameState) => ({
    market: currentMarket(g),
    rules: RULES_2026,
    rng: new Rng(1),
  });

  test.each([
    ["apartment-investment", "buy", "apartment"],
    ["car-replace", "residual", "car-plan"],
    ["viral-video", "continue", "creator"],
  ])("毎年の収支が続いている間はイベントが再発しない（%s）", (eventId, choiceId, streamId) => {
    let g = createGame({ seed: 1, startAge: 30 }, [
      { id: "a", name: "A", education: "highSchool" },
    ]);
    const [p] = g.players;
    const event = findEvent(eventId);
    const choice = event?.choices.find((c) => c.id === choiceId);
    if (!p || !event || !choice) throw new Error(`${eventId} のテストに必要なデータがありません`);
    addFlag(p, "has-car");

    const candidates = () => {
      const [player] = g.players;
      if (!player) throw new Error("プレイヤーがいません");
      return eligibleEvents(player, event.square, eventContext(g), stageOf(player.age));
    };
    expect(candidates()).toContain(event);
    applyEffects(p, choice.effects, ctxOf(g));
    const stream = p.streams.find((s) => s.id === streamId);
    if (!stream) throw new Error(`${streamId} の収支が始まっていません`);
    expect(candidates()).not.toContain(event);

    for (let year = 0; year < stream.yearsLeft; year++) {
      g = applyAction(g, { type: "endYear" });
    }
    expect(candidates()).toContain(event);
  });

  test("引っ越しで下がった家賃が続く間は、更新時の交渉だけ選べない", () => {
    let g = createGame({ seed: 1, startAge: 30 }, [
      { id: "a", name: "A", education: "highSchool" },
    ]);
    const [p] = g.players;
    const event = findEvent("rent-renewal");
    const move = event?.choices.find((c) => c.id === "move");
    if (!p || !event || !move) throw new Error("部屋の更新のテストに必要なデータがありません");
    p.housing = { kind: "rent", rent: man(72), homeValue: 0 };
    const pending = { eventId: event.id, square: event.square };
    const choices = () => availableChoices(g, p.id).map((c) => c.id);

    g.pending[p.id] = pending;
    expect(choices()).toEqual(["renew", "negotiate", "move"]);
    applyEffects(p, move.effects, ctxOf(g));
    const stream = p.streams.find((s) => s.id === "rent-cut");
    if (!stream) throw new Error("家賃の減額が始まっていません");
    expect(eligibleEvents(p, event.square, eventContext(g), stageOf(p.age))).toContain(event);
    expect(choices()).toEqual(["renew", "move"]);

    g.pending[p.id] = null;
    for (let year = 0; year < stream.yearsLeft; year++) {
      g = applyAction(g, { type: "endYear" });
    }
    g.pending[p.id] = pending;
    expect(choices()).toEqual(["renew", "negotiate", "move"]);
  });

  test("毎年続く支出は、決算のたびに引かれ、期間が終わると消える", () => {
    let g = newGame(21);
    const p = g.players[0];
    if (!p) throw new Error("no player");
    applyEffects(
      p,
      [{ type: "stream", id: "pet", label: "ペット", amount: -man(20), years: 2 }],
      ctxOf(g),
    );
    g = { ...g, players: [p] };
    g = applyAction(g, { type: "endYear" });
    expect(g.players[0]?.streams.length).toBe(1);
    g = applyAction(g, { type: "endYear" });
    expect(g.players[0]?.streams.length).toBe(0);
  });

  test("勝負は賭けた額だけが増減し、記録される", () => {
    const g = newGame(22);
    const p = g.players[0];
    if (!p) throw new Error("no player");
    p.cash = man(100);
    applyEffects(
      p,
      [{ type: "speculate", ratioOfCash: 0.5, winProbability: 0, winMultiple: 3, loseMultiple: 0 }],
      ctxOf(g),
    );
    expect(p.cash).toBe(man(50));
    expect(p.stats.speculationGain).toBe(-man(50));
  });

  test("持っている株の値段をまとめて変えられ、運用の損益に反映される", () => {
    const g = newGame(23);
    const p = g.players[0];
    if (!p) throw new Error("no player");
    p.cash = man(100);
    applyEffects(p, [{ type: "investAmount", asset: "growthStock", amount: man(100) }], ctxOf(g));
    expect(investmentProfit(p.portfolio)).toBe(0);
    applyEffects(
      p,
      [{ type: "positionMultiplier", asset: "growthStock", multiplier: 0.5 }],
      ctxOf(g),
    );
    expect(investmentProfit(p.portfolio)).toBe(-man(50));
  });
});

describe("プレイヤーのID", () => {
  test('"constructor" も最初はサイコロを振れて、2回目は断られる', () => {
    const game = createGame({ seed: 1 }, [{ id: "constructor", name: "A" }]);
    const rolled = applyAction(game, { type: "roll", playerId: "constructor" });
    const ready = { ...rolled, pending: Object.fromEntries([["constructor", null]]) };
    expect(() => applyAction(ready, { type: "roll", playerId: "constructor" })).toThrow(
      "今年はもうサイコロを振っています",
    );
  });

  test('"__proto__" は使えない', () => {
    expect(() => createGame({ seed: 1 }, [{ id: "__proto__", name: "A" }])).toThrow(GameError);
  });
});

/** 抽選に渡された確率を記録する乱数 */
class RecordingRng extends Rng {
  readonly probabilities: number[] = [];

  override chance(probability: number): boolean {
    this.probabilities.push(probability);
    return super.chance(probability);
  }
}

describe("表示する成功の見込み", () => {
  test.each([
    ["office-new-project", "office-new-project"],
    ["beautician-contest", "beautician-contest"],
    ["instructor-own-class", "instructor-certificate"],
  ])("準備をすると、次の勝負の見込みが上がる（%s）", (id, preparationId) => {
    const g = newGame();
    const p = g.players[0];
    if (!p) throw new Error("プレイヤーがいません");
    const preparation = findEvent(preparationId)?.choices.find((c) => c.tags.includes("prudent"));
    const challenge = findEvent(id)?.choices.find((c) => c.tags.includes("risky"));
    const flag = preparation?.effects.find((effect) => effect.type === "flag");
    const chance = challenge?.effects.find((effect) => effect.type === "chance");
    if (!flag || !chance) throw new Error(`${id} に準備か勝負の効果がありません`);

    const { news, market } = eventContext(g);
    const probability = () =>
      effectiveProbability(p, news, market.priceIndex, chance.probability, chance.odds);
    const before = probability();
    p.flags.push(flag.flag);
    expect(probability() - before).toBeCloseTo(0.15);
  });

  test("抽選で実際に使う確率と一致し、元のプレイヤーは変わらない", () => {
    const game = newGame();
    const player = game.players[0];
    if (!player) throw new Error("プレイヤーがいません");
    const market = { ...currentMarket(game), priceIndex: 1.3 };
    const news = { ...market, regime: "boom" as const };
    const half = annualExpenses(player, market.priceIndex) / 2;
    // 蓄えがちょうど境目の前後になる金額も試す
    const cashes = [0, man(300), man(500), man(1000), man(5000)].flatMap((c) => [
      c,
      Math.round(c * market.priceIndex + half),
    ]);
    let checked = 0;
    for (const event of ALL_EVENTS) {
      for (const choice of event.choices) {
        for (const [index, effect] of choice.effects.entries()) {
          if (effect.type !== "chance" && effect.type !== "speculate") continue;
          if (!effect.odds) continue;
          const base = effect.type === "chance" ? effect.probability : effect.winProbability;
          for (const cash of cashes) {
            const p = structuredClone(player);
            p.cash = cash;
            const before = structuredClone(p);
            const at = playerAtOdds(p, choice.effects, index, { market, rules: RULES_2026 });
            const shown = effectiveProbability(at, news, market.priceIndex, base, effect.odds);
            expect(p).toEqual(before);
            const rng = new RecordingRng(1);
            applyEffects(p, choice.effects, { market, news, rules: RULES_2026, rng });
            // 勝負に回すお金がないときは、抽選そのものをしない
            if (effect.type === "speculate" && rng.probabilities.length === 0) continue;
            // この抽選より前に、別の抽選がないこと
            expect(`${event.id}/${choice.id}:${rng.probabilities[0]}`).toBe(
              `${event.id}/${choice.id}:${shown}`,
            );
            checked += 1;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
