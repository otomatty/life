import {
  finalResult,
  formatYen,
  JOB_KIND_LABEL,
  JOB_LIST,
  JOB_RISK_LABEL,
  jobById,
  levelOf,
  playGame,
  STRATEGIES,
} from "@life/engine";

/** 計算エンジンの確認画面。盤面（HD-2D風）とシーンのイラストは次の段階で載せる。 */

function table(headers: readonly string[], rows: readonly (readonly string[])[]): HTMLTableElement {
  const element = document.createElement("table");
  const head = element.createTHead().insertRow();
  for (const text of headers) {
    const th = document.createElement("th");
    th.textContent = text;
    head.append(th);
  }
  const body = element.createTBody();
  for (const cells of rows) {
    const tr = body.insertRow();
    for (const text of cells) tr.insertCell().textContent = text;
  }
  return element;
}

function heading(text: string): HTMLHeadingElement {
  const h = document.createElement("h2");
  h.textContent = text;
  return h;
}

function note(text: string): HTMLParagraphElement {
  const p = document.createElement("p");
  p.className = "note";
  p.textContent = text;
  return p;
}

function strategyRows(seed: number): string[][] {
  return Object.values(STRATEGIES).map((s) => {
    const game = playGame(seed, [{ id: s.id, strategy: s.id }]);
    const player = game.players[0];
    if (!player) throw new Error("プレイヤーがいません");
    const result = finalResult(game, player);
    return [
      s.label,
      formatYen(result.realNetWorth),
      formatYen(result.investmentProfit),
      result.averageHappiness.toFixed(1),
      result.financialIndependenceAge === null ? "—" : `${result.financialIndependenceAge}歳`,
      formatYen(result.scamLoss),
    ];
  });
}

function jobRows(seed: number): string[][] {
  return JOB_LIST.map((job) => {
    const game = playGame(seed, [{ id: "p", strategy: "steady", jobId: job.id }]);
    const player = game.players[0];
    if (!player) throw new Error("プレイヤーがいません");
    const result = finalResult(game, player);
    // その職業でいちばん高かったレベルと年収（途中で職業が変わる場合は最初の職業の分）
    const years = player.history.filter((h) => h.jobId === job.id);
    const best = years.reduce((top, h) => Math.max(top, h.jobLevel), 1);
    const peak = years.reduce((top, h) => Math.max(top, h.gross), 0);
    return [
      job.name,
      JOB_KIND_LABEL[job.kind],
      JOB_RISK_LABEL[job.risk],
      `Lv${best} ${levelOf(jobById(job.id), best).title}`,
      formatYen(peak),
      formatYen(result.realNetWorth),
      result.averageHappiness.toFixed(1),
    ];
  });
}

function render(root: HTMLElement, seed: number): void {
  const controls = document.createElement("p");
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "別の景気で試す";
  button.addEventListener("click", () => render(root, seed + 1));
  controls.append(`景気の種: ${seed}　`, button);

  root.replaceChildren(
    controls,
    heading("生き方ごとの結果（大学卒の会社員）"),
    table(
      [
        "生き方",
        "70歳の純資産（実質）",
        "運用の損益（名目）",
        "平均の幸福度",
        "経済的自立",
        "詐欺の被害",
      ],
      strategyRows(seed),
    ),
    ...Object.values(STRATEGIES).map((s) => note(`${s.label}：${s.description}`)),
    heading(`職業ごとの結果（コツコツ積立・${JOB_LIST.length}種類）`),
    note(
      "年収や昇進の早さはゲーム用の目安で、実際の平均年収ではありません。同じ職業でも、景気や運で結果は大きく変わります。",
    ),
    table(
      [
        "職業",
        "働き方",
        "リスク",
        "いちばん高かったレベル",
        "最高の年収（名目）",
        "70歳の純資産（実質）",
        "平均の幸福度",
      ],
      jobRows(seed),
    ),
  );
}

const root = document.getElementById("app");
if (root) render(root, 1);
