import { finalResult, formatYen, playGame, STRATEGIES } from "@life/engine";

/** 計算エンジンの確認画面。盤面（HD-2D風）とシーンのイラストは次の段階で載せる。 */
function render(root: HTMLElement, seed: number): void {
  const rows = Object.values(STRATEGIES).map((s) => {
    const game = playGame(seed, [{ id: s.id, strategy: s.id }]);
    const player = game.players[0];
    if (!player) throw new Error("プレイヤーがいません");
    return { label: s.label, result: finalResult(game, player) };
  });

  const table = document.createElement("table");
  const head = table.createTHead().insertRow();
  for (const text of [
    "生き方",
    "70歳の純資産（実質）",
    "運用の損益（名目）",
    "平均の幸福度",
    "経済的自立",
    "詐欺の被害",
  ]) {
    const th = document.createElement("th");
    th.textContent = text;
    head.append(th);
  }
  const body = table.createTBody();
  for (const { label, result } of rows) {
    const tr = body.insertRow();
    const cells = [
      label,
      formatYen(result.realNetWorth),
      formatYen(result.investmentProfit),
      result.averageHappiness.toFixed(1),
      result.financialIndependenceAge === null ? "—" : `${result.financialIndependenceAge}歳`,
      formatYen(result.scamLoss),
    ];
    for (const text of cells) tr.insertCell().textContent = text;
  }

  const controls = document.createElement("p");
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "別の景気で試す";
  button.addEventListener("click", () => render(root, seed + 1));
  controls.append(`景気の種: ${seed}　`, button);

  root.replaceChildren(controls, table);
}

const root = document.getElementById("app");
if (root) render(root, 1);
