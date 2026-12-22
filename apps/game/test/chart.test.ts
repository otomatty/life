import { describe, expect, test } from "bun:test";
import {
  type ChartBox,
  chartAgeMarks,
  chartRange,
  chartTickValues,
  chartX,
  chartY,
  nearestIndex,
  shortChartName,
  staggerLabelYs,
} from "../src/chart";

const box: ChartBox = {
  width: 360,
  height: 220,
  padLeft: 8,
  padRight: 92,
  padTop: 12,
  padBottom: 28,
};

describe("グラフの座標", () => {
  test("マイナスの値も範囲に入り、座標が有限になる", () => {
    const range = chartRange([-500, 0, 1200]);
    expect(range.min).toBe(-500);
    expect(range.max).toBe(1200);
    const yNeg = chartY(-500, range, box);
    const yZero = chartY(0, range, box);
    const yPos = chartY(1200, range, box);
    expect(Number.isFinite(yNeg)).toBe(true);
    expect(yNeg).toBeGreaterThan(yZero);
    expect(yZero).toBeGreaterThan(yPos);
  });

  test("全部同じ値でも範囲がつぶれない", () => {
    const range = chartRange([100, 100, 100]);
    expect(range.max).toBeGreaterThan(range.min);
    const y = chartY(100, range, box);
    expect(Number.isFinite(y)).toBe(true);
    expect(chartX(0, 3, box)).toBeLessThan(chartX(2, 3, box));
    expect(nearestIndex(0, 3, box)).toBe(0);
    expect(nearestIndex(999, 3, box)).toBe(2);
  });

  test("全部ゼロでも壊れない", () => {
    const range = chartRange([0, 0]);
    expect(range.max).toBeGreaterThan(range.min);
    expect(Number.isFinite(chartY(0, range, box))).toBe(true);
  });

  test("縦軸の目盛りは3本か4本で、範囲の端を含む", () => {
    const range = chartRange([-100, 0, 300]);
    const four = chartTickValues(range, 4);
    expect(four.length).toBe(4);
    expect(four[0]).toBe(range.min);
    expect(four[3]).toBe(range.max);
    const three = chartTickValues(range, 3);
    expect(three.length).toBe(3);
    expect(three[0]).toBe(range.min);
    expect(three[2]).toBe(range.max);
  });

  test("横軸の年齢は20歳から70歳まで10歳ごと", () => {
    const ages = [];
    for (let age = 18; age <= 70; age++) ages.push(age);
    expect(chartAgeMarks(ages)).toEqual([
      { age: 20, index: 2 },
      { age: 30, index: 12 },
      { age: 40, index: 22 },
      { age: 50, index: 32 },
      { age: 60, index: 42 },
      { age: 70, index: 52 },
    ]);
  });
});

describe("グラフの名前", () => {
  test("近い名前は縦にずらし、離れている名前はそのまま", () => {
    expect(staggerLabelYs([10, 12, 40], 8, 0, 100)).toEqual([10, 18, 40]);
    expect(staggerLabelYs([20, 40], 8, 0, 100)).toEqual([20, 40]);
  });

  test("下にはみ出したら全体を上げる", () => {
    const shifted = staggerLabelYs([90, 92], 10, 0, 95);
    expect(shifted[1]).toBeLessThanOrEqual(95);
    expect((shifted[1] ?? 0) - (shifted[0] ?? 0)).toBeGreaterThanOrEqual(10);
  });

  test("人間は入力した名前、CPUは短い番号にする", () => {
    expect(shortChartName("you", "はな", true)).toBe("はな");
    expect(shortChartName("you", "あなた", true)).toBe("あなた");
    expect(shortChartName("cpu1", "CPU1 コツコツ積立", false)).toBe("CPU1");
    expect(shortChartName("cpu2", "CPU2 ハイリスク・ハイリターン", false)).toBe("CPU2");
  });
});
