/**
 * バランス確認用のシミュレーション。方針ごとに多数のゲームを自動で遊ばせ、結果の分布を表示する。
 * 使い方: bun run --filter '@life/engine' simulate -- 300
 */
import { finalResult, formatYen, playGame, STRATEGIES } from "../src/index";

const runs = Number(process.argv[2] ?? 200);
const ids = Object.keys(STRATEGIES);
const results: Record<string, number[]> = Object.fromEntries(ids.map((id) => [id, []]));
const happiness: Record<string, number[]> = Object.fromEntries(ids.map((id) => [id, []]));
const fi: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
const profit: Record<string, number[]> = Object.fromEntries(ids.map((id) => [id, []]));

for (let seed = 1; seed <= runs; seed++) {
  // 方針ごとに別のゲームで1人ずつ遊ばせる（同じ種なので市場は同じ）
  for (const id of ids) {
    const game = playGame(seed, [{ id, strategy: id }]);
    const player = game.players[0];
    if (!player) continue;
    const r = finalResult(game, player);
    results[id]?.push(r.realNetWorth);
    happiness[id]?.push(r.averageHappiness);
    profit[id]?.push(r.investmentProfit);
    if (r.financialIndependenceAge !== null) fi[id] = (fi[id] ?? 0) + 1;
  }
}

const quantile = (xs: number[], q: number): number => {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
};

console.log(`${runs}回ずつ自動プレイ（70歳時点の実質純資産）`);
for (const id of ids) {
  const xs = results[id] ?? [];
  const hs = happiness[id] ?? [];
  const avgH = hs.reduce((s, x) => s + x, 0) / Math.max(1, hs.length);
  const mean = xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length);
  const negative = xs.filter((x) => x < 0).length / Math.max(1, xs.length);
  const ps = profit[id] ?? [];
  const loss = ps.filter((x) => x < 0).length / Math.max(1, ps.length);
  console.log(
    `${STRATEGIES[id]?.label.padEnd(8, "　")}  下位10%: ${formatYen(quantile(xs, 0.1)).padStart(12)}  中央値: ${formatYen(quantile(xs, 0.5)).padStart(12)}  平均: ${formatYen(Math.round(mean)).padStart(12)}  上位10%: ${formatYen(quantile(xs, 0.9)).padStart(12)}  上位1%: ${formatYen(quantile(xs, 0.99)).padStart(12)}  幸福度: ${avgH.toFixed(1)}  経済的自立: ${(((fi[id] ?? 0) / runs) * 100).toFixed(0)}%  純資産マイナス: ${(negative * 100).toFixed(0)}%  運用損益の中央値: ${formatYen(quantile(ps, 0.5))}  運用で損: ${(loss * 100).toFixed(0)}%`,
  );
}
