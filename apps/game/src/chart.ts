/** 資産グラフの座標。マイナスや、全部同じ値でも壊れないようにする。 */

export interface ChartRange {
  min: number;
  max: number;
}

export interface ChartBox {
  width: number;
  height: number;
  padLeft: number;
  padRight: number;
  padTop: number;
  padBottom: number;
}

/** 0を含め、全部同じ値なら上下に余白を足す。 */
export function chartRange(values: readonly number[]): ChartRange {
  let min = 0;
  let max = 0;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (min === max) {
    const pad = Math.max(1, Math.abs(min) * 0.1);
    return { min: min - pad, max: max + pad };
  }
  return { min, max };
}

export function chartX(index: number, count: number, box: ChartBox): number {
  const inner = box.width - box.padLeft - box.padRight;
  if (count <= 1) return box.padLeft + inner / 2;
  return box.padLeft + (index / (count - 1)) * inner;
}

export function chartY(value: number, range: ChartRange, box: ChartBox): number {
  const inner = box.height - box.padTop - box.padBottom;
  const span = range.max - range.min;
  const t = span === 0 ? 0.5 : (value - range.min) / span;
  return box.padTop + (1 - t) * inner;
}

/** いちばん近い点の番号。範囲の外は端に寄せる。 */
export function nearestIndex(x: number, count: number, box: ChartBox): number {
  if (count <= 1) return 0;
  const inner = box.width - box.padLeft - box.padRight;
  if (inner <= 0) return 0;
  const t = (x - box.padLeft) / inner;
  const index = Math.round(t * (count - 1));
  return Math.min(count - 1, Math.max(0, index));
}

/** 縦軸の目盛り。3本か4本。 */
export function chartTickValues(range: ChartRange, count = 4): number[] {
  const n = count <= 3 ? 3 : 4;
  const ticks: number[] = [];
  for (let index = 0; index < n; index++) {
    ticks.push(range.min + ((range.max - range.min) * index) / (n - 1));
  }
  return ticks;
}

const AGE_MARKS = [20, 30, 40, 50, 60, 70] as const;

/** 横軸に出す年齢と、その年の番号。 */
export function chartAgeMarks(ages: readonly number[]): { age: number; index: number }[] {
  const marks: { age: number; index: number }[] = [];
  for (const age of AGE_MARKS) {
    const index = ages.indexOf(age);
    if (index >= 0) marks.push({ age, index });
  }
  return marks;
}

/**
 * 近いラベルを縦にずらす。元の並びで返す。
 * 下にはみ出したら全体を上げ、上にはみ出したら下げる。
 */
export function staggerLabelYs(
  ys: readonly number[],
  minGap: number,
  minY: number,
  maxY: number,
): number[] {
  const items = ys.map((y, index) => ({ y, index }));
  items.sort((a, b) => a.y - b.y || a.index - b.index);
  for (let index = 1; index < items.length; index++) {
    const prev = items[index - 1];
    const cur = items[index];
    if (!prev || !cur) continue;
    if (cur.y - prev.y < minGap) cur.y = prev.y + minGap;
  }
  const last = items[items.length - 1];
  if (last && last.y > maxY) {
    const overflow = last.y - maxY;
    for (const item of items) item.y -= overflow;
  }
  const first = items[0];
  if (first && first.y < minY) {
    const shift = minY - first.y;
    for (const item of items) item.y += shift;
  }
  const out = ys.slice();
  for (const item of items) out[item.index] = item.y;
  return out;
}

/** グラフの端に出す短い名前。人間は入力した名前、CPUは CPU1 のようにする。 */
export function shortChartName(id: string, name: string, human: boolean): string {
  if (human) return name;
  const matched = /^cpu(\d+)$/.exec(id);
  if (matched?.[1]) return `CPU${matched[1]}`;
  return name;
}
