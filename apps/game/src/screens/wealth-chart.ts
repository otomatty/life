import { formatYen, REGIME_LABEL, REGIMES, type Regime, yen } from "@life/engine";
import {
  type ChartBox,
  chartAgeMarks,
  chartRange,
  chartTickValues,
  chartX,
  chartY,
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

const BOX: ChartBox = {
  width: 360,
  height: 248,
  padLeft: 78,
  padRight: 52,
  padTop: 16,
  padBottom: 36,
};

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

export function renderWealthChart(
  parent: HTMLElement,
  years: readonly ChartYear[],
  series: readonly ChartSeries[],
): void {
  const allValues: number[] = [];
  for (const line of series) {
    for (const value of line.values) allValues.push(value);
  }
  const range = chartRange(allValues);
  const count = years.length;
  const svg = svgEl("svg", {
    class: "wealth-chart",
    viewBox: `0 0 ${BOX.width} ${BOX.height}`,
    role: "img",
    "aria-label": "実質の純資産の推移",
  });

  if (count > 0) {
    const bandWidth =
      count <= 1
        ? BOX.width - BOX.padLeft - BOX.padRight
        : (BOX.width - BOX.padLeft - BOX.padRight) / (count - 1);
    for (let index = 0; index < count; index++) {
      const year = years[index];
      if (!year) continue;
      const x = chartX(index, count, BOX) - bandWidth / 2;
      const rect = svgEl("rect", {
        class: REGIME_BAND[year.regime],
        x: String(Math.max(BOX.padLeft, x)),
        y: String(BOX.padTop),
        width: String(bandWidth),
        height: String(BOX.height - BOX.padTop - BOX.padBottom),
      });
      svg.append(rect);
    }
  }

  const ticks = chartTickValues(range, 4);
  for (const tick of ticks) {
    const y = chartY(tick, range, BOX);
    svg.append(
      svgEl("line", {
        class: "chart-grid",
        x1: String(BOX.padLeft),
        x2: String(BOX.width - BOX.padRight),
        y1: String(y),
        y2: String(y),
      }),
    );
    const tickLabel = svgEl("text", {
      class: "chart-tick",
      x: String(BOX.padLeft - 4),
      y: String(y + 4),
      "text-anchor": "end",
    });
    tickLabel.textContent = formatYen(yen(tick));
    svg.append(tickLabel);
  }

  const zeroY = chartY(0, range, BOX);
  svg.append(
    svgEl("line", {
      class: "chart-zero",
      x1: String(BOX.padLeft),
      x2: String(BOX.width - BOX.padRight),
      y1: String(zeroY),
      y2: String(zeroY),
    }),
  );

  const ages = years.map((year) => year.age);
  for (const mark of chartAgeMarks(ages)) {
    const x = chartX(mark.index, count, BOX);
    const ageLabel = svgEl("text", {
      class: "chart-tick",
      x: String(x),
      y: String(BOX.height - 10),
      "text-anchor": "middle",
    });
    ageLabel.textContent = `${mark.age}`;
    svg.append(ageLabel);
  }

  const endYs: number[] = [];
  for (let seriesIndex = 0; seriesIndex < series.length; seriesIndex++) {
    const line = series[seriesIndex];
    if (!line) continue;
    const points: string[] = [];
    for (let index = 0; index < line.values.length; index++) {
      const value = line.values[index] ?? 0;
      points.push(`${chartX(index, count, BOX)},${chartY(value, range, BOX)}`);
    }
    svg.append(
      svgEl("polyline", {
        class: `chart-line ${LINE_CLASS[seriesIndex] ?? "line-1"}`,
        fill: "none",
        points: points.join(" "),
      }),
    );
    const last = line.values[line.values.length - 1] ?? 0;
    endYs.push(chartY(last, range, BOX) + 4);
  }
  const labelYs = staggerLabelYs(endYs, 16, BOX.padTop + 10, BOX.height - BOX.padBottom - 4);
  for (let seriesIndex = 0; seriesIndex < series.length; seriesIndex++) {
    const line = series[seriesIndex];
    if (!line) continue;
    const label = svgEl("text", {
      class: "chart-name",
      x: String(BOX.width - BOX.padRight + 4),
      y: String(labelYs[seriesIndex] ?? BOX.padTop),
    });
    label.textContent = line.shortName;
    svg.append(label);
  }

  const readout = h("p", { class: "chart-readout", ariaLive: "polite" });
  let cursor = Math.max(0, count - 1);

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
    marker.setAttribute("cx", String(chartX(index, count, BOX)));
    const human = series.find((line) => line.human) ?? series[0];
    const value = human ? (year.values[human.id] ?? 0) : 0;
    marker.setAttribute("cy", String(chartY(value, range, BOX)));
  };

  const marker = svgEl("circle", { class: "chart-marker", r: "4", cx: "0", cy: "0" });
  svg.append(marker);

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
      const rect = svg.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * BOX.width;
      showAt(nearestIndex(x, count, BOX));
    },
    onPointerMove: (event) => {
      if (event.buttons === 0 && event.pointerType === "mouse") {
        const rect = svg.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width) * BOX.width;
        showAt(nearestIndex(x, count, BOX));
        return;
      }
      if (event.buttons > 0) {
        const rect = svg.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width) * BOX.width;
        showAt(nearestIndex(x, count, BOX));
      }
    },
  });
  wrap.append(svg);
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
  showAt(cursor);
}
