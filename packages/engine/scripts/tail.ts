/**
 * 結果の「すその」を調べる。上位1%・0.1%がどれくらいになるか、そのとき何が起きていたかを表示する。
 * 使い方: bun run --filter '@life/engine' tail -- highRisk 10000
 *   1つ目: 生き方（STRATEGIES の id）。2つ目: 回数（0.1%を見るには数千回以上）。3つ目: 職業のID（省略可）
 */
import {
  finalResult,
  findEvent,
  formatYen,
  investedValue,
  jobById,
  levelOf,
  playGame,
  STRATEGIES,
} from "../src/index";

const strategy = process.argv[2] ?? "highRisk";
const runs = Number(process.argv[3] ?? 5000);
const jobId = process.argv[4];
if (!STRATEGIES[strategy]) throw new Error(`生き方がありません: ${strategy}`);

interface Row {
  seed: number;
  worth: number;
  summary: string;
}

const rows: Row[] = [];
for (let seed = 1; seed <= runs; seed++) {
  const game = playGame(seed, [{ id: "p", strategy, ...(jobId ? { jobId } : {}) }]);
  const p = game.players[0];
  if (!p) continue;
  const r = finalResult(game, p);
  const price = game.market.at(-1)?.priceIndex ?? 1;
  let growth = 0;
  for (const account of ["tsumitate", "growth", "taxable"] as const) {
    growth += p.portfolio.positions[account].growthStock.value;
  }
  // 当たった勝負（リスクを取る選択肢で、結果が「当たり」だったもの）と、持ち株の大化け
  const wins: string[] = [];
  for (const e of game.resolved) {
    const event = findEvent(e.eventId);
    const choice = event?.choices.find((c) => c.id === e.choiceId);
    const risky = choice?.tags.includes("risky") === true;
    if ((risky && e.outcomes[0] === true) || e.eventId === "growth-jackpot") {
      wins.push(`${event?.title ?? e.eventId}(${game.config.startAge + e.yearIndex}歳)`);
    }
  }
  let bestGross = 0;
  let bestAge = 0;
  for (const h of p.history) {
    const real = h.gross / (game.market[h.yearIndex]?.priceIndex ?? 1);
    if (real > bestGross) {
      bestGross = real;
      bestAge = h.age;
    }
  }
  const job = jobById(p.career.jobId);
  rows.push({
    seed,
    worth: r.realNetWorth,
    summary: [
      `種${seed}`,
      `純資産 ${formatYen(r.realNetWorth)}`,
      `投資 ${formatYen(Math.round(investedValue(p.portfolio) / price))}（うち成長株 ${formatYen(Math.round(growth / price))}）`,
      `現金・預金 ${formatYen(Math.round((p.cash + p.portfolio.deposit) / price))}`,
      `最後の職業 ${job.name} Lv${p.career.level}「${levelOf(job, p.career.level).title}」`,
      `最高の年収 ${formatYen(Math.round(bestGross))}（${bestAge}歳）`,
      `当たった勝負: ${wins.join("、") || "なし"}`,
    ].join(" ｜ "),
  });
}

rows.sort((a, b) => a.worth - b.worth);
const at = (q: number): number =>
  rows[Math.min(rows.length - 1, Math.floor(q * rows.length))]?.worth ?? 0;
const mean = rows.reduce((s, r) => s + r.worth, 0) / Math.max(1, rows.length);

console.log(
  `${STRATEGIES[strategy]?.label}${jobId ? `・${jobById(jobId).name}` : ""}（${runs}回。70歳時点の実質純資産。金額は開始時点の物価）`,
);
for (const [label, q] of [
  ["下位0.1%", 0.001],
  ["下位1%", 0.01],
  ["下位10%", 0.1],
  ["中央値", 0.5],
  ["上位10%", 0.9],
  ["上位1%", 0.99],
  ["上位0.1%", 0.999],
] as const) {
  console.log(`${label.padEnd(8, "　")} ${formatYen(at(q)).padStart(14)}`);
}
console.log(`${"最大".padEnd(8, "　")} ${formatYen(rows.at(-1)?.worth ?? 0).padStart(14)}`);
console.log(`${"平均".padEnd(8, "　")} ${formatYen(Math.round(mean)).padStart(14)}`);

const top = Math.max(3, Math.ceil(runs / 1000));
console.log(`\n上位0.1%（${top}件）で起きていたこと:`);
for (const row of rows.slice(-top).reverse()) console.log(`- ${row.summary}`);
console.log("\n下位0.1%で起きていたこと:");
for (const row of rows.slice(0, Math.min(top, 5))) console.log(`- ${row.summary}`);
