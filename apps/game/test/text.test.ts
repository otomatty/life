import { describe, expect, test } from "bun:test";
import { chanceLabel, formatFactor } from "../src/text";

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
