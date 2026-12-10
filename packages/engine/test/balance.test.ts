import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { finalResult, playGame, STRATEGIES } from "../src/index";

/**
 * バランス検証。特定の生き方が有利になりすぎたり、学びと逆の結果になったりしていないかを確かめる。
 * 乱数で揺れるので、多数のゲームの分布で比べる。種は固定なので、結果は毎回同じになる。
 *
 * 目指す形:
 * - コツコツ積立は、預金だけ・下がると売るより中央値が大きい
 * - 一発逆転は、期待値（平均）はコツコツ積立と同じくらい。ただしブレが大きい
 *   （外れると運用で損をし、当たると大きく伸びる）。中央値はマイナスにしない
 */
const RUNS = 120;
setDefaultTimeout(180_000);

interface Summary {
  worth: number[];
  profit: number[];
  scam: number[];
}

function summarize(strategy: string, runs: number): Summary {
  const s: Summary = { worth: [], profit: [], scam: [] };
  for (let seed = 1; seed <= runs; seed++) {
    const game = playGame(seed, [{ id: strategy, strategy }]);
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

describe("バランス", () => {
  expect(Object.keys(STRATEGIES).sort()).toEqual(["cashOnly", "gambler", "panic", "steady"]);
  const steady = summarize("steady", RUNS);
  const gambler = summarize("gambler", RUNS);
  const cashOnly = summarize("cashOnly", 40);
  const panic = summarize("panic", 40);

  test("長期の積立は、預金だけより資産が増えやすい", () => {
    expect(quantile(steady.worth, 0.5)).toBeGreaterThan(quantile(cashOnly.worth, 0.5));
  });

  test("下落のたびに売ると、積立を続けるより不利になりやすい", () => {
    expect(quantile(steady.worth, 0.5)).toBeGreaterThan(quantile(panic.worth, 0.5));
  });

  test("一発逆転の期待値（平均）は、コツコツ積立と同じくらい", () => {
    const ratio = mean(gambler.worth) / mean(steady.worth);
    expect(ratio).toBeGreaterThan(0.6);
    expect(ratio).toBeLessThan(1.7);
  });

  test("一発逆転はブレが大きい（下振れも上振れも積立より大きい）", () => {
    expect(quantile(gambler.worth, 0.1)).toBeLessThan(quantile(steady.worth, 0.1));
    expect(quantile(gambler.worth, 0.97)).toBeGreaterThan(quantile(steady.worth, 0.97));
  });

  test("一発逆転は、外れると運用で損をするが、中央値はマイナスにならない", () => {
    const lossShare = share(gambler.profit, (x) => x < 0);
    expect(lossShare).toBeGreaterThan(0.15);
    expect(lossShare).toBeLessThan(0.6);
    expect(quantile(gambler.worth, 0.5)).toBeGreaterThan(0);
    expect(share(gambler.worth, (x) => x < 0)).toBeLessThan(0.15);
  });

  test("コツコツ積立は、運用で損をすることがまれ", () => {
    expect(share(steady.profit, (x) => x < 0)).toBeLessThan(0.1);
  });

  test("慎重な方針では詐欺や不正利用の損失がない", () => {
    expect(quantile(steady.scam, 1)).toBe(0);
  });
});
