import { describe, expect, test } from "bun:test";
import {
  adjustLifestyle,
  applyAction,
  COSTS,
  createGame,
  createPlayer,
  type GameState,
  lifestyleTarget,
  livingFloor,
  livingSpend,
  man,
} from "../src/index";

function play(
  jobId: string,
  years: number,
  living: "frugal" | "standard" | "comfortable",
): GameState {
  let g = createGame({ seed: 3, endAge: 70 }, [{ id: "a", name: "A", jobId }]);
  for (let i = 0; i < years; i++) {
    g = applyAction(g, { type: "setPlan", playerId: "a", plan: { living } });
    g = applyAction(g, { type: "endYear" });
  }
  return g;
}

describe("収入に合わせて上がる生活水準", () => {
  test("収入が少ないうちは最低ラインの生活費、増えると割合で決まる", () => {
    const p = createPlayer({ id: "a", name: "A", jobId: "retail" });
    expect(lifestyleTarget(p, man(200))).toBe(livingFloor(p));
    expect(lifestyleTarget(p, man(600))).toBe(
      Math.round(man(600) * COSTS.lifestyle.share.standard),
    );
    expect(lifestyleTarget(p, man(600))).toBeGreaterThan(lifestyleTarget(p, man(400)));
  });

  test("節約・ふつう・ゆとりの順に、同じ収入でも使う額が増える", () => {
    const p = createPlayer({ id: "a", name: "A", jobId: "retail" });
    const at = (living: "frugal" | "standard" | "comfortable") => {
      p.plan.living = living;
      return lifestyleTarget(p, man(800));
    };
    expect(at("frugal")).toBeLessThan(at("standard"));
    expect(at("standard")).toBeLessThan(at("comfortable"));
  });

  test("とても高い収入では、増えた分を使う割合が下がる", () => {
    const p = createPlayer({ id: "a", name: "A", jobId: "retail" });
    const share = COSTS.lifestyle.share.standard;
    expect(lifestyleTarget(p, man(5000))).toBeLessThan(man(5000) * share);
    expect(lifestyleTarget(p, man(5000))).toBeGreaterThan(lifestyleTarget(p, man(1200)));
  });

  test("上げるのは早く、下げるのはゆっくり（一度上げた暮らしは下げにくい）", () => {
    const p = createPlayer({ id: "a", name: "A", jobId: "retail" });
    const floor = livingFloor(p);
    adjustLifestyle(p, man(1000));
    const afterRaise = livingSpend(p);
    const target = lifestyleTarget(p, man(1000));
    expect(afterRaise - floor).toBeCloseTo((target - floor) * COSTS.lifestyle.up, -2);
    for (let i = 0; i < 5; i++) adjustLifestyle(p, man(1000));
    const high = livingSpend(p);
    expect(high).toBeGreaterThan(target * 0.95);
    // 収入が半分になっても、1年ではあまり下がらない
    const squeezed = adjustLifestyle(p, man(400));
    expect(squeezed).toBe(true);
    expect(livingSpend(p)).toBeGreaterThan(high * 0.75);
    expect(livingSpend(p)).toBeLessThan(high);
  });

  test("収入の高い職業ほど、生活費も大きくなる", () => {
    const doctor = play("doctor", 30, "standard").players[0];
    const retail = play("retail", 30, "standard").players[0];
    expect(doctor?.history.at(-1)?.lifestyle ?? 0).toBeGreaterThan(
      (retail?.history.at(-1)?.lifestyle ?? 0) * 1.5,
    );
  });

  test("暮らしを大きくしない人ほど、同じ収入でも資産が増える", () => {
    const worth = (living: "frugal" | "standard" | "comfortable"): number =>
      play("office", 40, living).players[0]?.history.at(-1)?.netWorth ?? 0;
    expect(worth("frugal")).toBeGreaterThan(worth("standard"));
    expect(worth("standard")).toBeGreaterThan(worth("comfortable"));
  });

  test("学生のあいだは生活水準が動かない", () => {
    const p = play("office", 0, "standard").players[0];
    const student = createGame({ seed: 1 }, [{ id: "s", name: "S", jobId: "teacher" }]);
    const after = applyAction(student, { type: "endYear" }).players[0];
    expect(after?.lifestyle).toBe(0);
    expect(p?.lifestyle).toBe(0);
  });

  test("スポーツ選手は引退後に収入が下がっても、しばらく高い生活費が続く", () => {
    const g = play("athlete", 20, "standard");
    const history = g.players[0]?.history ?? [];
    const peak = Math.max(...history.filter((h) => h.age <= 33).map((h) => h.lifestyle));
    const afterExit = history.find((h) => h.age === 35)?.lifestyle ?? 0;
    const floor = man(170);
    if (peak > floor * 1.5) expect(afterExit).toBeGreaterThan(floor);
  });
});
