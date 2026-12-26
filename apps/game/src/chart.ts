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

export interface ChartScale {
  min: number;
  max: number;
  step: number;
  ticks: number[];
}

export interface ChartPlotSize {
  width: number;
  height: number;
  fontSize: number;
}

const MAN = 10_000;
const OKU = 100_000_000;
const PC_CHART_WIDTH = 720;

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

/** 1・2・5×10のべき乗のうち、raw 以上でいちばん小さい刻み。金額なので1円未満にはしない。 */
export function niceChartStep(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 1) return 1;
  const exp = Math.floor(Math.log10(raw));
  const mag = 10 ** exp;
  const frac = raw / mag;
  let nice = 10;
  if (frac <= 1) nice = 1;
  else if (frac <= 2) nice = 2;
  else if (frac <= 5) nice = 5;
  return Math.max(1, Math.round(nice * mag));
}

function ticksFromScale(min: number, max: number, step: number): number[] {
  const ticks: number[] = [];
  const count = Math.round((max - min) / step);
  for (let index = 0; index <= count; index++) {
    const tick = Math.round(min + index * step);
    ticks.push(tick === 0 ? 0 : tick);
  }
  return ticks;
}

/**
 * 縦軸の範囲と目盛り。0を必ず含み、端はきりのよい値まで広げる。
 * 全部0のときは、0円と1万円が見えるようにする。
 */
export function chartScale(dataMin: number, dataMax: number): ChartScale {
  let min = Math.min(0, dataMin);
  let max = Math.max(0, dataMax);
  if (min === 0 && max === 0) max = MAN;
  const span = max - min;
  const step = niceChartStep(span / 4);
  min = Math.floor(min / step) * step;
  max = Math.ceil(max / step) * step;
  if (min === max) max = min + step;
  if (min === 0) min = 0;
  if (max === 0) max = 0;
  return { min, max, step, ticks: ticksFromScale(min, max, step) };
}

/** 値の列から縦軸の目盛りを作る。 */
export function chartScaleOf(values: readonly number[]): ChartScale {
  let min = 0;
  let max = 0;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return chartScale(min, max);
}

/** 縦軸の目盛り。きりのよい値で、0を含む。 */
export function chartTickValues(range: ChartRange): number[] {
  return chartScale(range.min, range.max).ticks;
}

/** 目盛り用の短い金額。「2億円」「5,000万円」「0円」。 */
export function formatChartTick(value: number): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(Math.round(value));
  if (abs === 0) return "0円";
  if (abs < MAN) return `${sign}${abs.toLocaleString("ja-JP")}円`;
  if (abs >= OKU && abs % (OKU / 2) === 0) {
    const oku = abs / OKU;
    const label = Number.isInteger(oku) ? oku.toLocaleString("ja-JP") : oku.toFixed(1);
    return `${sign}${label}億円`;
  }
  const man = abs / MAN;
  if (Number.isInteger(man)) return `${sign}${man.toLocaleString("ja-JP")}万円`;
  return `${sign}${abs.toLocaleString("ja-JP")}円`;
}

/** ラベルの幅の目安。漢字は1文字ぶん、数字や記号は少し狭く見る。 */
export function chartLabelWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const char of text) {
    width += char.charCodeAt(0) > 255 ? fontSize : fontSize * 0.62;
  }
  return width;
}

/** いちばん長い目盛りが収まる左の余白。 */
export function chartPadLeft(ticks: readonly number[], fontSize: number): number {
  let longest = 0;
  for (const tick of ticks) {
    longest = Math.max(longest, chartLabelWidth(formatChartTick(tick), fontSize));
  }
  return Math.ceil(longest + 10);
}

/** 表示幅に合わせたグラフの大きさと文字の大きさ。 */
export function chartPlotSize(width: number): ChartPlotSize {
  const plotWidth = Math.max(1, Math.round(width));
  const pc = plotWidth >= PC_CHART_WIDTH;
  return {
    width: plotWidth,
    height: pc ? 320 : 240,
    fontSize: pc ? 13 : 12,
  };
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
 * 幅に収まらない名前は、末尾を「…」にして短くする。
 * 絵文字を途中で切らないように、Array.from で1文字ずつに分けて数える。
 */
export function fitChartLabel(text: string, maxWidth: number, fontSize: number): string {
  if (chartLabelWidth(text, fontSize) <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length > 0 && chartLabelWidth(`${chars.join("")}…`, fontSize) > maxWidth) {
    chars.pop();
  }
  return `${chars.join("")}…`;
}

/**
 * 近いラベルを縦にずらして、minY〜maxY の中に収める。元の並びで返す。
 * 上から順に間を空け、下にはみ出した分は下の端から詰め直す。
 * 全部が入りきらない高さのときは、間隔を等分に縮めて、上下の端を優先する。
 */
export function staggerLabelYs(
  ys: readonly number[],
  minGap: number,
  minY: number,
  maxY: number,
): number[] {
  const items = ys.map((y, index) => ({ y, index }));
  items.sort((a, b) => a.y - b.y || a.index - b.index);
  const gap = items.length > 1 ? Math.min(minGap, (maxY - minY) / (items.length - 1)) : 0;
  let lowest = minY;
  for (const item of items) {
    item.y = Math.max(item.y, lowest);
    lowest = item.y + gap;
  }
  let highest = maxY;
  for (const item of [...items].reverse()) {
    item.y = Math.min(item.y, highest);
    highest = item.y - gap;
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
