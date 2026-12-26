import { describe, expect, test } from "bun:test";
import {
  type ChartBox,
  chartAgeMarks,
  chartLabelWidth,
  chartPadLeft,
  chartPlotSize,
  chartRange,
  chartScale,
  chartScaleOf,
  chartTickValues,
  chartX,
  chartY,
  fitChartLabel,
  formatChartTick,
  nearestIndex,
  niceChartStep,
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

function isNiceStep(step: number): boolean {
  if (!Number.isInteger(step) || step < 1) return false;
  const exp = Math.floor(Math.log10(step));
  const mag = 10 ** exp;
  const frac = step / mag;
  return frac === 1 || frac === 2 || frac === 5;
}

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

  test("縦軸の目盛りはきりのよい値で、0を含み、範囲の端まで広がる", () => {
    const scale = chartScale(-100, 300);
    expect(scale.ticks[0]).toBe(scale.min);
    expect(scale.ticks[scale.ticks.length - 1]).toBe(scale.max);
    expect(scale.ticks).toContain(0);
    expect(scale.min).toBeLessThanOrEqual(-100);
    expect(scale.max).toBeGreaterThanOrEqual(300);
    expect(isNiceStep(scale.step)).toBe(true);
    for (const tick of scale.ticks) {
      expect(tick / scale.step).toBe(Math.round(tick / scale.step));
    }
    expect(chartTickValues({ min: -100, max: 300 })).toEqual(scale.ticks);
  });

  test("大きな金額でも1・2・5の刻みになり、0を含む", () => {
    const scale = chartScaleOf([0, 120_000_000, 683_630_000]);
    expect(scale.ticks).toContain(0);
    expect(isNiceStep(scale.step)).toBe(true);
    expect(scale.min).toBe(0);
    expect(scale.max).toBeGreaterThanOrEqual(683_630_000);
    expect(scale.ticks[0]).toBe(scale.min);
    expect(scale.ticks[scale.ticks.length - 1]).toBe(scale.max);
    expect(niceChartStep(170_907_500)).toBe(200_000_000);
  });

  test("全部ゼロでも0を含む目盛りになる", () => {
    const scale = chartScaleOf([0, 0]);
    expect(scale.ticks).toContain(0);
    expect(scale.max).toBeGreaterThan(scale.min);
    expect(isNiceStep(scale.step)).toBe(true);
  });

  test("目盛りの金額は短く出す", () => {
    expect(formatChartTick(0)).toBe("0円");
    expect(formatChartTick(200_000_000)).toBe("2億円");
    expect(formatChartTick(150_000_000)).toBe("1.5億円");
    expect(formatChartTick(50_000_000)).toBe("5,000万円");
    expect(formatChartTick(-50_000_000)).toBe("-5,000万円");
    expect(formatChartTick(10_000)).toBe("1万円");
  });

  test("左の余白はいちばん長い目盛りが収まる幅になる", () => {
    const ticks = [0, 50_000_000, 200_000_000];
    const pad = chartPadLeft(ticks, 13);
    const longest = Math.max(
      chartLabelWidth(formatChartTick(0), 13),
      chartLabelWidth(formatChartTick(50_000_000), 13),
      chartLabelWidth(formatChartTick(200_000_000), 13),
    );
    expect(pad).toBeGreaterThanOrEqual(longest);
    expect(chartPadLeft([-50_000_000, 0], 13)).toBeGreaterThan(chartPadLeft([0, 10_000], 13));
  });

  test("表示幅に合わせて高さと文字の大きさを決める", () => {
    expect(chartPlotSize(360)).toEqual({ width: 360, height: 240, fontSize: 12 });
    expect(chartPlotSize(936)).toEqual({ width: 936, height: 320, fontSize: 13 });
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

describe("端のラベル", () => {
  test("下の端に集まっても、全部が範囲に入り、間隔も守る", () => {
    const ys = staggerLabelYs([18, 216, 216, 216], 16, 24, 208);
    expect(ys).toEqual([24, 176, 192, 208]);
  });

  test("入りきらないときは、間隔を等分に縮める", () => {
    expect(staggerLabelYs([50, 50, 50, 50], 16, 10, 40)).toEqual([10, 20, 30, 40]);
  });

  test("長い名前は幅に収まるように省略し、短い名前はそのまま", () => {
    for (const size of [12, 13]) {
      expect(fitChartLabel("あなた", 48, size)).toBe("あなた");
      expect(fitChartLabel("CPU1", 48, size)).toBe("CPU1");
      const cut = fitChartLabel("あいうえおかきくけこさし", 48, size);
      expect(cut.endsWith("…")).toBe(true);
      expect(chartLabelWidth(cut, size)).toBeLessThanOrEqual(48);
    }
    expect(fitChartLabel("😀😀😀😀😀😀", 48, 12)).toBe("😀😀😀…");
  });
});
