import { describe, expect, test } from "bun:test";
import { deriveSeed } from "@life/engine";
import { compareAutoPlayer, runCompareGame } from "../src/compare";

describe("比較用の自動プレイ", () => {
  test("最初の職業・学歴・種が渡る", () => {
    const setup = {
      name: "あなた",
      jobId: "engineer",
      education: "university" as const,
      seed: 99,
      cpus: [],
    };
    const auto = compareAutoPlayer(setup, "skilled");
    expect(auto.jobId).toBe("engineer");
    expect(auto.education).toBe("university");
    expect(auto.strategy).toBe("skilled");
    const game = runCompareGame(setup, "steady");
    expect(game.config.seed).toBe(99);
    expect(game.players[0]?.career.jobId).toBe("engineer");
    expect(game.players[0]?.career.education).toBe("university");
    expect(game.market[0]?.priceIndex).toBeGreaterThan(0);
    const again = runCompareGame(setup, "steady");
    expect(again.market).toEqual(game.market);
    expect(game.diceState["you"]).toBeDefined();
    expect(deriveSeed(99, "dice:0")).toBeGreaterThan(0);
  });
});
