import { formatYen, REGIME_LABEL, REGIMES, type Regime } from "@life/engine";
import {
  type ChartBox,
  chartAgeMarks,
  chartPadLeft,
  chartPlotSize,
  chartScaleOf,
  chartX,
  chartY,
  fitChartLabel,
  formatChartTick,
  nearestIndex,
  staggerLabelYs,
} from "../chart";
import { h } from "../dom";

export interface ChartSeries {
  id: string;
  name: string;
  shortName: string;
  values: readonly number[];
  human: boolean;
}

export interface ChartYear {
  age: number;
  regime: Regime;
  values: Record<string, number>;
}

const PAD_RIGHT = 52;
/** 線の端と名前の間 */
const NAME_GAP = 4;
const PAD_TOP = 14;
const PAD_BOTTOM = 28;

const REGIME_BAND: Record<Regime, string> = {
  boom: "band-boom",
  normal: "band-normal",
  recession: "band-recession",
  crisis: "band-crisis",
};

const LINE_CLASS = ["line-you", "line-1", "line-2", "line-3"];

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  return el;
}

function regimeOf(label: string): Regime {
  for (const regime of REGIMES) {
    if (REGIME_LABEL[regime] === label) return regime;
  }
  return "normal";
}

export { regimeOf };

function chartBoxFor(width: number, ticks: readonly number[]): ChartBox {
  const size = chartPlotSize(width);
  return {
    width: size.width,
    height: size.height,
    padLeft: chartPadLeft(ticks, size.fontSize),
    padRight: PAD_RIGHT,
    padTop: PAD_TOP,
    padBottom: PAD_BOTTOM,
  };
}

export function renderWealthChart(
  parent: HTMLElement,
  years: readonly ChartYear[],
  series: readonly ChartSeries[],
): void {
  const allValues: number[] = [];
  for (const line of series) {
    for (const value of line.values) allValues.push(value);
  }
  const scale = chartScaleOf(allValues);
  const range = { min: scale.min, max: scale.max };
  const ticks = scale.ticks;
  const count = years.length;

  const readout = h("p", { class: "chart-readout", ariaLive: "polite" });
  let cursor = Math.max(0, count - 1);
  let box = chartBoxFor(360, ticks);
  let svg: SVGSVGElement | undefined;
  let marker: SVGCircleElement | undefined;
  let lastWidth = 0;
  let resizeObserver: ResizeObserver | undefined;
  let goneObserver: MutationObserver | undefined;

  const stopWatching = (): void => {
    resizeObserver?.disconnect();
    goneObserver?.disconnect();
    resizeObserver = undefined;
    goneObserver = undefined;
  };

  const showAt = (index: number): void => {
    cursor = index;
    const year = years[index];
    if (!year) {
      readout.textContent = "";
      return;
    }
    const parts = [`${year.age}歳`, REGIME_LABEL[year.regime]];
    for (const line of series) {
      parts.push(`${line.name} ${formatYen(year.values[line.id] ?? 0)}`);
    }
    readout.textContent = parts.join("　");
    if (!marker) return;
    marker.setAttribute("cx", String(chartX(index, count, box)));
    const human = series.find((line) => line.human) ?? series[0];
    const value = human ? (year.values[human.id] ?? 0) : 0;
    marker.setAttribute("cy", String(chartY(value, range, box)));
  };

  const pointerIndex = (event: PointerEvent): number => {
    if (!svg) return cursor;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return cursor;
    const x = ((event.clientX - rect.left) / rect.width) * box.width;
    return nearestIndex(x, count, box);
  };

  const wrap = h("div", {
    class: "chart-wrap",
    tabIndex: 0,
    ariaLabel: "資産の推移。左右のキーで年を動かせます",
    onKeyDown: (event) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        showAt(Math.max(0, cursor - 1));
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        showAt(Math.min(count - 1, cursor + 1));
      }
    },
    onPointerDown: (event) => {
      showAt(pointerIndex(event));
    },
    onPointerMove: (event) => {
      if (event.buttons === 0 && event.pointerType === "mouse") {
        showAt(pointerIndex(event));
        return;
      }
      if (event.buttons > 0) showAt(pointerIndex(event));
    },
  });

  const paint = (): void => {
    const measured = wrap.clientWidth;
    const width = measured > 0 ? measured : lastWidth || 360;
    if (width === lastWidth && svg) return;
    lastWidth = width;
    box = chartBoxFor(width, ticks);
    const size = chartPlotSize(width);
    const next = svgEl("svg", {
      class: "wealth-chart",
      viewBox: `0 0 ${box.width} ${box.height}`,
      width: String(box.width),
      height: String(box.height),
      role: "img",
      "aria-label": "実質の純資産の推移",
    });

    if (count > 0) {
      const bandWidth =
        count <= 1
          ? box.width - box.padLeft - box.padRight
          : (box.width - box.padLeft - box.padRight) / (count - 1);
      for (let index = 0; index < count; index++) {
        const year = years[index];
        if (!year) continue;
        const x = chartX(index, count, box) - bandWidth / 2;
        const rect = svgEl("rect", {
          class: REGIME_BAND[year.regime],
          x: String(Math.max(box.padLeft, x)),
          y: String(box.padTop),
          width: String(bandWidth),
          height: String(box.height - box.padTop - box.padBottom),
        });
        next.append(rect);
      }
    }

    for (const tick of ticks) {
      const y = chartY(tick, range, box);
      next.append(
        svgEl("line", {
          class: "chart-grid",
          x1: String(box.padLeft),
          x2: String(box.width - box.padRight),
          y1: String(y),
          y2: String(y),
        }),
      );
      const tickLabel = svgEl("text", {
        class: "chart-tick",
        x: String(box.padLeft - 4),
        y: String(y + size.fontSize * 0.35),
        "text-anchor": "end",
      });
      tickLabel.textContent = formatChartTick(tick);
      next.append(tickLabel);
    }

    const zeroY = chartY(0, range, box);
    next.append(
      svgEl("line", {
        class: "chart-zero",
        x1: String(box.padLeft),
        x2: String(box.width - box.padRight),
        y1: String(zeroY),
        y2: String(zeroY),
      }),
    );

    const ages = years.map((year) => year.age);
    for (const mark of chartAgeMarks(ages)) {
      const x = chartX(mark.index, count, box);
      const ageLabel = svgEl("text", {
        class: "chart-tick",
        x: String(x),
        y: String(box.height - 8),
        "text-anchor": "middle",
      });
      ageLabel.textContent = `${mark.age}`;
      next.append(ageLabel);
    }

    const endYs: number[] = [];
    for (let seriesIndex = 0; seriesIndex < series.length; seriesIndex++) {
      const line = series[seriesIndex];
      if (!line) continue;
      const points: string[] = [];
      for (let index = 0; index < line.values.length; index++) {
        const value = line.values[index] ?? 0;
        points.push(`${chartX(index, count, box)},${chartY(value, range, box)}`);
      }
      next.append(
        svgEl("polyline", {
          class: `chart-line ${LINE_CLASS[seriesIndex] ?? "line-1"}`,
          fill: "none",
          points: points.join(" "),
        }),
      );
      const last = line.values[line.values.length - 1] ?? 0;
      endYs.push(chartY(last, range, box) + 4);
    }
    const labelYs = staggerLabelYs(endYs, 16, box.padTop + 10, box.height - box.padBottom - 4);
    // style.css は、画面の幅が広いと名前の文字を13pxにする。大きいほうに合わせて省略する。
    const nameSize = window.matchMedia("(min-width: 720px)").matches ? 13 : size.fontSize;
    for (let seriesIndex = 0; seriesIndex < series.length; seriesIndex++) {
      const line = series[seriesIndex];
      if (!line) continue;
      const label = svgEl("text", {
        class: "chart-name",
        x: String(box.width - box.padRight + NAME_GAP),
        y: String(labelYs[seriesIndex] ?? box.padTop),
      });
      label.textContent = fitChartLabel(line.shortName, PAD_RIGHT - NAME_GAP, nameSize);
      next.append(label);
    }

    marker = svgEl("circle", { class: "chart-marker", r: "4", cx: "0", cy: "0" });
    next.append(marker);
    svg = next;
    wrap.replaceChildren(next);
    showAt(cursor);
  };

  parent.append(wrap, readout);

  const legend = h("ul", { class: "legend" });
  for (const regime of REGIMES) {
    legend.append(
      h(
        "li",
        {},
        h("span", { class: `swatch ${REGIME_BAND[regime]}` }, REGIME_LABEL[regime].slice(0, 1)),
        REGIME_LABEL[regime],
      ),
    );
  }
  parent.append(h("p", { class: "note" }, "背景の帯は、その年の景気です。"), legend);

  const people = h("ul", { class: "legend chart-legend", ariaLabel: "線の意味" });
  for (let seriesIndex = 0; seriesIndex < series.length; seriesIndex++) {
    const line = series[seriesIndex];
    if (!line) continue;
    people.append(
      h(
        "li",
        {},
        h("span", {
          class: `line-swatch ${LINE_CLASS[seriesIndex] ?? "line-1"}`,
          ariaHidden: "true",
        }),
        line.name,
      ),
    );
  }
  parent.append(people);

  paint();
  resizeObserver = new ResizeObserver(() => {
    if (!wrap.isConnected) {
      stopWatching();
      return;
    }
    paint();
  });
  resizeObserver.observe(wrap);
  goneObserver = new MutationObserver(() => {
    if (!wrap.isConnected) stopWatching();
  });
  goneObserver.observe(document.documentElement, { childList: true, subtree: true });
}
