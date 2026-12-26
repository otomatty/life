import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { finalResult, JOB_LIST, playGame, STRATEGIES } from "../src/index";

/**
 * バランス検証。特定の生き方が有利になりすぎたり、学びと逆の結果になったりしていないかを確かめる。
 * 乱数で揺れるので、多数のゲームの分布で比べる。種は固定なので、結果は毎回同じになる。
 *
 * 目指す形:
 * - コツコツ積立は、預金だけ・下がると売るより中央値が大きい
 * - ハイリスク・ハイリターン（状況を見ずに勝負する）は、期待値は積立と同じくらいかやや上。
 *   ただしブレが大きく、ふつうは積立に負ける。中央値はマイナスにしない
 * - 攻めと守りの両立（守りを固め、見込みが高い時だけ勝負する）は、積立より大きく増える
 * - ハイリスクの職業は、安定した職業より下振れも上振れも大きい
 */
// 平均はごく一部の大当たりで大きく動くため、120回では想定した範囲を外れやすい。
const RUNS = 400;
setDefaultTimeout(240_000);

interface Summary {
  worth: number[];
  profit: number[];
  scam: number[];
}

function summarize(strategy: string, runs: number, jobId?: string): Summary {
  const s: Summary = { worth: [], profit: [], scam: [] };
  for (let seed = 1; seed <= runs; seed++) {
    const game = playGame(seed, [{ id: "p", strategy, ...(jobId ? { jobId } : {}) }]);
    const player = game.players[0];
    if (!player) continue;
    const r = finalResult(game, player);
    s.worth.push(r.realNetWorth);
    s.profit.push(r.investmentProfit);
    s.scam.push(r.scamLoss);
  }
  return s;
}

const quantile = (xs: number[], q: number): number =>
  [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))] ?? 0;
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const share = (xs: number[], f: (x: number) => boolean): number =>
  xs.filter(f).length / Math.max(1, xs.length);

describe("生き方のバランス", () => {
  expect(Object.keys(STRATEGIES).sort()).toEqual([
    "cashOnly",
    "highRisk",
    "panic",
    "skilled",
    "steady",
  ]);
  const steady = summarize("steady", RUNS);
  const highRisk = summarize("highRisk", RUNS);
  const skilled = summarize("skilled", RUNS);
  const cashOnly = summarize("cashOnly", 40);
  const panic = summarize("panic", 40);

  test("長期の積立は、預金だけより資産が増えやすい", () => {
    expect(quantile(steady.worth, 0.5)).toBeGreaterThan(quantile(cashOnly.worth, 0.5));
  });

  test("下落のたびに売ると、積立を続けるより不利になりやすい", () => {
    expect(quantile(steady.worth, 0.5)).toBeGreaterThan(quantile(panic.worth, 0.5));
  });

  test("ハイリスク・ハイリターンの期待値（平均）は、積立と同じくらいかやや上", () => {
    const ratio = mean(highRisk.worth) / mean(steady.worth);
    expect(ratio).toBeGreaterThan(0.75);
    expect(ratio).toBeLessThan(1.7);
  });

  test("ハイリスク・ハイリターンはブレが大きい（下振れも上振れも積立より大きい）", () => {
    expect(quantile(highRisk.worth, 0.1)).toBeLessThan(quantile(steady.worth, 0.1));
    expect(quantile(highRisk.worth, 0.5)).toBeLessThan(quantile(steady.worth, 0.5));
    expect(quantile(highRisk.worth, 0.97)).toBeGreaterThan(quantile(steady.worth, 0.97) * 1.3);
  });

  test("ハイリスク・ハイリターンは、外れると運用で損をするが、中央値はマイナスにならない", () => {
    const lossShare = share(highRisk.profit, (x) => x < 0);
    expect(lossShare).toBeGreaterThan(0.15);
    expect(lossShare).toBeLessThan(0.6);
    expect(quantile(highRisk.worth, 0.5)).toBeGreaterThan(0);
    expect(share(highRisk.worth, (x) => x < 0)).toBeLessThan(0.1);
  });

  test("攻めと守りを両立すると、積立より大きく増える（中央値も平均も）", () => {
    expect(quantile(skilled.worth, 0.5)).toBeGreaterThan(quantile(steady.worth, 0.5) * 1.2);
    expect(mean(skilled.worth)).toBeGreaterThan(mean(steady.worth) * 1.2);
    expect(quantile(skilled.worth, 0.5)).toBeGreaterThan(quantile(highRisk.worth, 0.5));
  });

  test("攻めと守りの両立は、下振れも小さい（無謀な勝負をしない）", () => {
    expect(quantile(skilled.worth, 0.1)).toBeGreaterThan(quantile(steady.worth, 0.1) * 0.9);
    expect(share(skilled.profit, (x) => x < 0)).toBeLessThan(0.1);
    expect(quantile(skilled.scam, 1)).toBe(0);
  });

  test("コツコツ積立は、運用で損をすることがまれで、詐欺にもあわない", () => {
    expect(share(steady.profit, (x) => x < 0)).toBeLessThan(0.1);
    expect(quantile(steady.scam, 1)).toBe(0);
  });
});

describe("職業のバランス", () => {
  test("どの職業でも最後まで遊べて、ふつうは資産がプラスで終わる", () => {
    for (const job of JOB_LIST) {
      const s = summarize("steady", 8, job.id);
      expect(s.worth.length).toBe(8);
      for (const w of s.worth) expect(Number.isFinite(w)).toBe(true);
      expect(`${job.id}:${quantile(s.worth, 0.5) > 0}`).toBe(`${job.id}:true`);
    }
  });

  test("起業家は会社員より、下振れも上振れも大きく、期待値は同じくらいかやや上", () => {
    // 80回では下位10%の順序がぶれやすいため、両方とも240回で比べる。
    const office = summarize("steady", 240, "office");
    const founder = summarize("steady", 240, "founder");
    expect(quantile(founder.worth, 0.1)).toBeLessThan(quantile(office.worth, 0.1));
    expect(quantile(founder.worth, 0.9)).toBeGreaterThan(quantile(office.worth, 0.9));
    const ratio = mean(founder.worth) / mean(office.worth);
    expect(ratio).toBeGreaterThan(0.8);
    expect(ratio).toBeLessThan(1.8);
  });

  test("公務員は職を失わず、資産がマイナスで終わらない", () => {
    const civil = summarize("steady", 60, "civil");
    expect(quantile(civil.worth, 0.1)).toBeGreaterThan(0);
    expect(share(civil.worth, (x) => x < 0)).toBe(0);
  });
});
