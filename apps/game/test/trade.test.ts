import { describe, expect, test } from "bun:test";
import { man, RULES_2026 } from "@life/engine";
import { applyHumanTrade, followSession, HUMAN_ID, startSession } from "../src/session";
import { commonBuyBlockReason } from "../src/trade";

function readySession() {
  const session = startSession({
    name: "売買",
    jobId: "office",
    education: "highSchool",
    seed: 1,
    cpus: [],
  });
  const player = session.game.players[0];
  if (!player) throw new Error("プレイヤーがいません");
  player.cash = man(80);
  return { ...session, game: { ...session.game, players: [player] } };
}

describe("続けての売買", () => {
  test("最新の状態から2回買うと、両方の持ち分が残る", () => {
    const start = readySession();
    const live = followSession(start);
    live.apply({
      type: "trade",
      playerId: HUMAN_ID,
      trades: [{ side: "buy", account: "taxable", asset: "worldIndex", amount: man(10) }],
    });
    const after = applyHumanTrade(live.get(), {
      side: "buy",
      account: "taxable",
      asset: "bond",
      amount: man(10),
    });
    const you = after.game.players[0];
    expect(you?.portfolio.positions.taxable.worldIndex.cost).toBe(man(10));
    expect(you?.portfolio.positions.taxable.bond.cost).toBe(man(10));
  });
});

describe("買えない共通の理由", () => {
  test("現金がないことは商品ごとではなく共通の理由になる", () => {
    const session = readySession();
    const player = session.game.players[0];
    if (!player) throw new Error("プレイヤーがいません");
    player.cash = 0;
    expect(commonBuyBlockReason(player, "taxable", RULES_2026)).toBe("買える現金がありません");
  });
});
