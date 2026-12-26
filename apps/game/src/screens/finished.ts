import {
  BASE_HAPPINESS,
  findEvent,
  formatYen,
  happinessTotals,
  REGIME_LABEL,
  ranking,
  scoreBreakdown,
  TOPIC_LABEL,
  type Topic,
} from "@life/engine";
import { shortChartName } from "../chart";
import {
  COMPARE_STRATEGY_IDS,
  type CompareRow,
  compareRowFromGame,
  runCompareGame,
} from "../compare";
import { h } from "../dom";
import { HUMAN_ID, humanPlayer, type Session } from "../session";
import { happinessBreakdown } from "../text";
import { renderHappinessTable } from "./settlement";
import { type ChartSeries, type ChartYear, regimeOf, renderWealthChart } from "./wealth-chart";

let compareRun = 0;

/** 結果画面を離れたら、比較の計算を止める。 */
export function cancelFinishedWork(): void {
  compareRun += 1;
}

const TOPICS = [
  "household",
  "spend",
  "prepare",
  "grow",
  "borrow",
  "fraud",
  "career",
] as const satisfies readonly Topic[];

function points(value: number): string {
  return `${(Math.round(value * 10) / 10).toLocaleString("ja-JP")}点`;
}

function fiText(age: number | null): string {
  return age === null ? "届かなかった" : `${age}歳`;
}

export function renderFinished(root: HTMLElement, session: Session, onTitle: () => void): void {
  const you = humanPlayer(session);
  const ranks = ranking(session.game);
  const youRank = ranks.findIndex((row) => row.playerId === HUMAN_ID) + 1;
  const breakdown = scoreBreakdown(session.game, you);
  const result = ranks.find((row) => row.playerId === HUMAN_ID);
  const happiness = happinessBreakdown(you.happiness, happinessTotals(you));
  const happinessTitle = "一生で幸福度を動かしたもの";

  root.append(h("h1", {}, "70歳の結果"));
  root.append(
    h(
      "p",
      { class: "disclaimer" },
      "架空の市場による学習用のシミュレーションで、将来の成績を示すものではありません。",
    ),
  );

  const rankList = h("ul", { class: "ranking" });
  for (const [index, row] of ranks.entries()) {
    rankList.append(
      h("li", {}, `${index + 1}位　${row.name}　${row.score.toLocaleString("ja-JP")}点`),
    );
  }
  root.append(
    h("h2", {}, "順位と点数"),
    h("p", {}, `${you.name}は${youRank}位、${breakdown.score.toLocaleString("ja-JP")}点です。`),
    rankList,
    h("h3", {}, "点数の内訳"),
    h(
      "ul",
      {},
      h("li", {}, `資産 ${points(breakdown.wealth)}`),
      h("li", {}, `幸福度 ${points(breakdown.happiness)}`),
      h("li", {}, `経済的自立の早さ ${points(breakdown.independence)}`),
    ),
    h(
      "p",
      { class: "note" },
      "内訳を足して四捨五入すると、合計の点数になります。資産だけでなく、幸福度と、生活費の25年分の金融資産に届いた早さも見ています。",
    ),
    h(
      "details",
      { class: "fold" },
      h("summary", {}, happinessTitle),
      h(
        "p",
        { class: "note" },
        `はじめの${BASE_HAPPINESS}から、70歳の${happiness.current}になるまでに動いた分です。点数には、毎年の幸福度の平均を使います。`,
      ),
      renderHappinessTable(happiness, happinessTitle),
    ),
  );

  const years: ChartYear[] = [];
  const series: ChartSeries[] = session.game.players.map((player) => ({
    id: player.id,
    name: player.name,
    shortName: shortChartName(player.id, player.name, player.id === HUMAN_ID),
    values: player.history.map((row) => row.realNetWorth),
    human: player.id === HUMAN_ID,
  }));
  for (const row of you.history) {
    const values: Record<string, number> = {};
    for (const player of session.game.players) {
      const found = player.history.find((item) => item.yearIndex === row.yearIndex);
      values[player.id] = found?.realNetWorth ?? 0;
    }
    years.push({ age: row.age, regime: regimeOf(row.regime), values });
  }

  root.append(h("h2", {}, "資産の推移"));
  root.append(
    h("p", { class: "note" }, "金額は、物価の影響を除いた純資産です。マイナスの年もあります。"),
  );
  const chartMount = h("div");
  root.append(chartMount);
  renderWealthChart(chartMount, years, series);

  const table = h("table", { class: "money-table finished-table" });
  const headCells: HTMLElement[] = [h("th", {}, "年齢"), h("th", {}, "景気")];
  for (const line of series) headCells.push(h("th", { class: "num" }, line.name));
  table.append(h("thead", {}, h("tr", {}, ...headCells)));
  const body = h("tbody");
  for (const year of years) {
    const cells: HTMLElement[] = [
      h("td", {}, `${year.age}歳`),
      h("td", {}, REGIME_LABEL[year.regime]),
    ];
    for (const line of series) {
      cells.push(h("td", { class: "num" }, formatYen(year.values[line.id] ?? 0)));
    }
    body.append(h("tr", {}, ...cells));
  }
  table.append(body);
  root.append(
    h(
      "details",
      { class: "fold" },
      h("summary", {}, "資産の推移の表"),
      h("div", { class: "table-wrap", tabIndex: 0, ariaLabel: "資産の推移の表" }, table),
    ),
  );

  root.append(
    h("h2", {}, "同じ景気で、別の生き方をしていたら"),
    h(
      "p",
      {},
      "同じ景気、同じサイコロの目、同じ最初の職業と学歴で、5つの生き方を最後まで進めた場合です。どれが正しいかを決めるものではありません。",
    ),
  );
  const compareMount = h("div", { class: "compare-mount", ariaLive: "polite" });
  const status = h("p", { class: "note" }, "比較の計算をしています。");
  compareMount.append(status);
  root.append(compareMount);

  const selfRow: CompareRow | null = result
    ? {
        strategy: "you",
        label: `${you.name}（今回）`,
        realNetWorth: result.realNetWorth,
        averageHappiness: result.averageHappiness,
        financialIndependenceAge: result.financialIndependenceAge,
        investmentProfit: result.investmentProfit,
        scamLoss: result.scamLoss,
      }
    : null;

  compareRun += 1;
  const run = compareRun;
  const stopped = (): boolean => run !== compareRun || !root.isConnected;

  const rows: CompareRow[] = selfRow ? [selfRow] : [];
  const paintCompare = (): void => {
    const tableCompare = h("table", { class: "money-table finished-table" });
    tableCompare.append(
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          h("th", {}, "生き方"),
          h("th", { class: "num" }, "純資産"),
          h("th", { class: "num" }, "平均の幸福度"),
          h("th", { class: "fi" }, "経済的自立"),
          h("th", { class: "num" }, "運用の損益"),
          h("th", { class: "num" }, "詐欺の被害"),
        ),
      ),
    );
    const compareBody = h("tbody");
    for (const row of rows) {
      compareBody.append(
        h(
          "tr",
          {},
          h("td", {}, row.label),
          h("td", { class: "num" }, formatYen(row.realNetWorth)),
          h("td", { class: "num" }, String(row.averageHappiness)),
          h("td", { class: "fi" }, fiText(row.financialIndependenceAge)),
          h("td", { class: "num" }, formatYen(row.investmentProfit)),
          h("td", { class: "num" }, formatYen(row.scamLoss)),
        ),
      );
    }
    tableCompare.append(compareBody);
    compareMount.replaceChildren(
      status,
      h("div", { class: "table-wrap", tabIndex: 0, ariaLabel: "生き方の比較の表" }, tableCompare),
    );
  };
  paintCompare();

  const runNext = (index: number): void => {
    if (stopped()) return;
    const strategy = COMPARE_STRATEGY_IDS[index];
    if (!strategy) {
      status.textContent = "比較の計算が終わりました。";
      paintCompare();
      return;
    }
    status.textContent = `比較の計算中です（${index + 1}/${COMPARE_STRATEGY_IDS.length}）。`;
    window.setTimeout(() => {
      if (stopped()) return;
      const game = runCompareGame(session.setup, strategy);
      rows.push(compareRowFromGame(game, strategy));
      paintCompare();
      runNext(index + 1);
    }, 0);
  };
  runNext(0);

  root.append(h("h2", {}, "お金のまとめ"));
  if (result) {
    const money = h("table", { class: "money-table" });
    const pensionStart =
      you.career.pensionStartedAt === null ? `（${you.plan.pensionStartAge}歳から）` : "";
    const items: [string, string][] = [
      [
        "1年にもらえる年金（開始時点の物価）",
        `${formatYen(result.realPensionAnnual)}${pensionStart}`,
      ],
      ["払った税金・社会保険料", formatYen(result.taxPaid)],
      ["払った利息", formatYen(result.interestPaid)],
      ["詐欺の被害", formatYen(result.scamLoss)],
      ["運用の損益", formatYen(result.investmentProfit)],
    ];
    const moneyBody = h("tbody");
    for (const [label, value] of items) {
      moneyBody.append(h("tr", {}, h("th", {}, label), h("td", { class: "num" }, value)));
    }
    money.append(moneyBody);
    root.append(h("div", { class: "table-wrap" }, money));
  }

  root.append(h("h2", {}, "選んだ選択肢と解説"));
  let topic: Topic | "all" = "all";
  const lessonMount = h("div");
  const filterRow = h("div", { class: "filters", role: "group", ariaLabel: "学びの分類でしぼる" });

  const records = session.game.resolved
    .filter((record) => record.playerId === HUMAN_ID)
    .slice()
    .sort((a, b) => a.yearIndex - b.yearIndex);

  const paintLessons = (): void => {
    lessonMount.replaceChildren();
    const buttons = filterRow.querySelectorAll("button");
    for (const button of buttons) {
      if (!(button instanceof HTMLButtonElement)) continue;
      button.setAttribute("aria-pressed", button.dataset["topic"] === topic ? "true" : "false");
    }
    let shown = 0;
    for (const record of records) {
      const event = findEvent(record.eventId);
      if (!event) continue;
      if (topic !== "all" && event.topic !== topic) continue;
      shown += 1;
      const choice = event.choices.find((item) => item.id === record.choiceId);
      const age = session.game.config.startAge + record.yearIndex;
      lessonMount.append(
        h(
          "article",
          { class: "lesson-card" },
          h("h3", {}, `${age}歳　${event.title}`),
          h("p", { class: "note" }, TOPIC_LABEL[event.topic]),
          h("p", {}, `選んだこと: ${choice?.label ?? "選んだ内容は記録されています。"}`),
          h("p", {}, record.lesson),
        ),
      );
    }
    if (shown === 0) lessonMount.append(h("p", {}, "この分類の記録はありません。"));
  };

  filterRow.append(
    h(
      "button",
      {
        class: "filter",
        dataset: { topic: "all" },
        ariaPressed: "true",
        onClick: () => {
          topic = "all";
          paintLessons();
        },
      },
      "すべて",
    ),
  );
  for (const item of TOPICS) {
    filterRow.append(
      h(
        "button",
        {
          class: "filter",
          dataset: { topic: item },
          ariaPressed: "false",
          onClick: () => {
            topic = item;
            paintLessons();
          },
        },
        TOPIC_LABEL[item],
      ),
    );
  }
  root.append(filterRow, lessonMount);
  paintLessons();

  root.append(
    h(
      "p",
      { class: "disclaimer" },
      "架空の市場による学習用のシミュレーションで、将来の成績を示すものではありません。",
    ),
    h(
      "div",
      { class: "play-again" },
      h(
        "button",
        {
          class: "primary",
          onClick: () => {
            cancelFinishedWork();
            onTitle();
          },
        },
        "もう一度遊ぶ",
      ),
    ),
  );
}
