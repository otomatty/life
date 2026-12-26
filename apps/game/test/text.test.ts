import { describe, expect, test } from "bun:test";
import { annualExpenses, createGame, currentMarket, findEvent, man, rulesOf } from "@life/engine";
import { chanceLabel, chanceViews, formatFactor } from "../src/text";

describe("成功の見込みの表示", () => {
  test("5%未満は「5%未満」", () => {
    expect(chanceLabel(0.02)).toBe("5%未満");
    expect(chanceLabel(0.049)).toBe("5%未満");
  });

  test("丸めて100%になるときは「95%以上」", () => {
    expect(chanceLabel(0.98)).toBe("95%以上");
    expect(chanceLabel(1)).toBe("95%以上");
  });

  test("ふつうの見込みは約何%と出す", () => {
    expect(chanceLabel(0.3)).toBe("約30%");
    expect(chanceLabel(0.95)).toBe("約95%");
  });
});

describe("見込みの内訳", () => {
  test("去年の景気の上乗せが0なら影響なしと出す", () => {
    expect(formatFactor({ kind: "news", label: "去年の景気", delta: 0, max: 0 })).toBe(
      "去年の景気 今は影響なし",
    );
  });
});

describe("先に払う選択肢の見込み", () => {
  const game = createGame({ seed: 1 }, [{ id: "a", name: "A", education: "highSchool" }]);
  const choice = findEvent("second-career")?.choices.find((c) => c.id === "open");
  const player = game.players[0];
  if (!choice || !player) throw new Error("テストの準備ができません");

  for (const priceIndex of [1, 1.5]) {
    const ctx = {
      market: { ...currentMarket(game), priceIndex },
      rules: rulesOf(game),
      news: null,
    };
    const view = (cash: number) => {
      const p = structuredClone(player);
      p.cash = cash;
      p.portfolio.deposit = 0;
      return chanceViews(p, choice.effects, ctx)[0];
    };
    const half = Math.ceil(annualExpenses(player, priceIndex) / 2);
    const paid = Math.round(man(500) * priceIndex);

    test(`払うと蓄えが足りなくなる人には乗せない（物価指数${priceIndex}）`, () => {
      const result = view(paid + half - 1);
      expect(result?.probability).toBeCloseTo(0.3);
      expect(result?.factors.find((f) => f.kind === "buffer")?.delta).toBe(0);
    });

    test(`払ったあとも蓄えが残る人には乗せる（物価指数${priceIndex}）`, () => {
      const result = view(paid + half);
      expect(result?.probability).toBeCloseTo(0.45);
      const buffer = result?.factors.find((f) => f.kind === "buffer");
      expect(buffer?.label).toBe("払ったあとに残る、生活費6か月分の蓄え");
    });
  }
});
