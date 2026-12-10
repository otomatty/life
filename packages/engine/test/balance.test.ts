import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { finalResult, playGame, STRATEGIES } from "../src/index";

/**
 * バランス検証。特定の生き方が有利になりすぎたり、学びと逆の結果になったりしていないかを確かめる。
 * 乱数で揺れるので、多数のゲームの中央値で比べる。
 */
const RUNS = 40;
setDefaultTimeout(120_000);

function medians(): Record<string, { netWorth: number; scamLoss: number }> {
  const out: Record<string, { netWorth: number; scamLoss: number }> = {};
  for (const id of Object.keys(STRATEGIES)) {
    const worth: number[] = [];
    const scam: number[] = [];
    for (let seed = 1; seed <= RUNS; seed++) {
      const game = playGame(seed, [{ id, strategy: id }]);
      const player = game.players[0];
      if (!player) continue;
      const r = finalResult(game, player);
      worth.push(r.realNetWorth);
      scam.push(r.scamLoss);
    }
    const mid = (xs: number[]): number =>
      [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
    out[id] = { netWorth: mid(worth), scamLoss: mid(scam) };
  }
  return out;
}

describe("バランス", () => {
  const m = medians();

  test("長期の積立は、預金だけより資産が増えやすい", () => {
    expect(m["steady"]?.netWorth ?? 0).toBeGreaterThan(m["cashOnly"]?.netWorth ?? 0);
  });

  test("下落のたびに売ると、積立を続けるより不利になりやすい", () => {
    expect(m["steady"]?.netWorth ?? 0).toBeGreaterThan(m["panic"]?.netWorth ?? 0);
  });

  test("集中投資と高い生活水準は、中央値では不利", () => {
    expect(m["steady"]?.netWorth ?? 0).toBeGreaterThan(m["gambler"]?.netWorth ?? 0);
  });

  test("だまされない方針では詐欺の損失がない", () => {
    expect(m["steady"]?.scamLoss).toBe(0);
    expect(m["gambler"]?.scamLoss ?? 0).toBeGreaterThan(0);
  });
});
