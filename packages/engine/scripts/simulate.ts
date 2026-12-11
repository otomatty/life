/**
 * バランス確認用のシミュレーション。多数のゲームを自動で遊ばせ、結果の分布を表示する。
 * 使い方: bun run --filter '@life/engine' simulate -- 300 [jobs]
 *   1つ目: 回数。2つ目に jobs（すべての職業）か、職業のIDをカンマ区切りで付けると、職業ごとの結果も表示する。
 *   3つ目に only を付けると、職業ごとの結果だけを表示する。
 */
import {
  finalResult,
  formatYen,
  JOB_LIST,
  JOB_RISK_LABEL,
  playGame,
  STRATEGIES,
} from "../src/index";

const runs = Number(process.argv[2] ?? 200);
const jobArg = process.argv[3];
const jobIds = jobArg === "jobs" ? JOB_LIST.map((j) => j.id) : (jobArg?.split(",") ?? []);
const onlyJobs = process.argv[4] === "only";

const quantile = (xs: number[], q: number): number => {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
};
const mean = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
const pad = (text: string, width: number): string => text.padEnd(width, "　");
const money = (value: number): string => formatYen(Math.round(value)).padStart(12);

interface Row {
  worth: number[];
  happiness: number[];
  profit: number[];
  level: number[];
  fi: number;
}

function simulate(strategy: string, jobId?: string): Row {
  const row: Row = { worth: [], happiness: [], profit: [], level: [], fi: 0 };
  for (let seed = 1; seed <= runs; seed++) {
    const game = playGame(seed, [{ id: "p", strategy, ...(jobId ? { jobId } : {}) }]);
    const player = game.players[0];
    if (!player) continue;
    const r = finalResult(game, player);
    row.worth.push(r.realNetWorth);
    row.happiness.push(r.averageHappiness);
    row.profit.push(r.investmentProfit);
    row.level.push(Math.max(...player.history.map((h) => h.jobLevel)));
    if (r.financialIndependenceAge !== null) row.fi += 1;
  }
  return row;
}

function line(label: string, row: Row): string {
  const negative = row.worth.filter((x) => x < 0).length / Math.max(1, row.worth.length);
  const loss = row.profit.filter((x) => x < 0).length / Math.max(1, row.profit.length);
  return [
    pad(label, 14),
    `下位10%:${money(quantile(row.worth, 0.1))}`,
    `中央値:${money(quantile(row.worth, 0.5))}`,
    `平均:${money(mean(row.worth))}`,
    `上位10%:${money(quantile(row.worth, 0.9))}`,
    `上位1%:${money(quantile(row.worth, 0.99))}`,
    `幸福度:${mean(row.happiness).toFixed(1)}`,
    `最高Lv:${mean(row.level).toFixed(1)}`,
    `自立:${((row.fi / runs) * 100).toFixed(0)}%`,
    `純資産マイナス:${(negative * 100).toFixed(0)}%`,
    `運用で損:${(loss * 100).toFixed(0)}%`,
  ].join("  ");
}

if (!onlyJobs) {
  console.log(`■ 生き方ごと（会社員・大学卒、${runs}回ずつ。70歳時点の実質純資産）`);
  for (const id of Object.keys(STRATEGIES)) {
    console.log(line(STRATEGIES[id]?.label ?? id, simulate(id)));
  }
}

if (jobIds.length > 0) {
  console.log(`\n■ 職業ごと（コツコツ積立、${runs}回ずつ）`);
  for (const job of JOB_LIST.filter((j) => jobIds.includes(j.id))) {
    console.log(
      line(`${job.name}〔${JOB_RISK_LABEL[job.risk]}〕`.slice(0, 14), simulate("steady", job.id)),
    );
  }
}
