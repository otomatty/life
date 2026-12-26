import { describe, expect, test } from "bun:test";
import {
  annualExpenses,
  createGame,
  currentMarket,
  type Effect,
  findEvent,
  man,
  rulesOf,
} from "@life/engine";
import {
  allocationHint,
  allocationPercents,
  chanceLabel,
  chanceText,
  chanceViews,
  formatFactor,
  happinessBreakdown,
  happinessLine,
  outcomesText,
} from "../src/text";

describe("幸福度の内訳の表示", () => {
  test("前後の幸福度を先に丸め、ほかの行を足した残りを気持ちが戻る分にする", () => {
    const view = happinessBreakdown(
      58.36,
      [
        { id: "event", amount: 1 },
        { id: "study", amount: -0.37 },
        { id: "savings", amount: 0.04 },
        { id: "drift", amount: -0.15 },
      ],
      57.84,
    );
    expect(view).toEqual({
      current: 58.4,
      change: 0.6,
      rows: [
        { label: "出来事", value: "+1" },
        { label: "学びの負担", value: "−0.4" },
      ],
      total: "+0.6",
    });
    expect(happinessLine(view, false)).toBe("幸福度は58.4で、前年より0.6上がりました。");
  });

  test("はじめの年は50との差を使い、丸めた内訳が合計と一致する", () => {
    const view = happinessBreakdown(49.72, [
      { id: "event", amount: 0.14 },
      { id: "living", amount: -0.44 },
      { id: "drift", amount: 0.02 },
    ]);
    expect(view.rows).toEqual([
      { label: "出来事", value: "+0.1" },
      { label: "暮らしの水準", value: "−0.4" },
    ]);
    expect(view.total).toBe("−0.3");
    expect(happinessLine(view, true)).toBe("幸福度は49.7で、はじめの50より0.3下がりました。");
  });

  test("丸めた合計とほかの行に差があれば、気持ちが戻る分の行に出す", () => {
    const view = happinessBreakdown(50.16, [
      { id: "event", amount: 0.08 },
      { id: "living", amount: 0.04 },
      { id: "limit", amount: 0.04 },
    ]);
    expect(view.rows).toEqual([
      { label: "出来事", value: "+0.1" },
      { label: "時間がたって、ふだんの気持ちに戻る", value: "+0.1" },
    ]);
    expect(view.total).toBe("+0.2");
  });

  test("表示上変わらないときは0を合計に出し、文はこれまでと同じ", () => {
    const view = happinessBreakdown(50.04, [{ id: "event", amount: 0.04 }]);
    expect(view.rows).toEqual([]);
    expect(view.total).toBe("0");
    expect(happinessLine(view, true)).toBe("幸福度は50です。");
    expect(happinessLine(view, false)).toBe("幸福度は50で、前年と変わりません。");
  });
});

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

function effectsOf(path: string): readonly Effect[] {
  const [eventId = "", choiceId] = path.split("/");
  const choice = findEvent(eventId)?.choices.find((c) => c.id === choiceId);
  if (!choice) throw new Error(`テストの準備ができません: ${path}`);
  return choice.effects;
}

function viewsOf(effects: readonly Effect[]) {
  const game = createGame({ seed: 1 }, [{ id: "a", name: "A", education: "highSchool" }]);
  const player = game.players[0];
  if (!player) throw new Error("テストの準備ができません");
  return chanceViews(player, effects, {
    market: currentMarket(game),
    rules: rulesOf(game),
    news: null,
  });
}

describe("困ったことが起きるかもしれない抽選", () => {
  const troubles: [string, number][] = [
    ["illness/work", 0.3],
    ["lost-wallet/wait", 0.3],
    ["long-illness/early", 0.4],
    ["harsh-workplace/endure", 0.35],
    ["self-illness/push", 0.4],
    ["early-retirement/stay", 0.3],
    ["office-automation/same", 0.5],
    ["public-side-job/secret", 0.25],
    ["self-unpaid/consult", 0.3],
    ["shop-review/fake", 0.5],
    ["creator-sponsor/hide", 0.4],
    ["buy-now-pay-later/later", 0.3],
    ["overseas-trip/none", 0.05],
  ];
  for (const [path, probability] of troubles) {
    test(`${path} は困ったことが起きる見込みを出す`, () => {
      const [view] = viewsOf(effectsOf(path));
      expect(view?.trouble).toBe(true);
      expect(view?.probability).toBeCloseTo(probability);
    });
  }

  test("見込みの言葉", () => {
    const [view] = viewsOf(effectsOf("overseas-trip/none"));
    if (!view) throw new Error("テストの準備ができません");
    expect(chanceText(view)).toBe("困ったことが起きる見込み 約5%");
  });

  test("ふつうの挑戦と speculate は成功の見込みのまま", () => {
    for (const path of ["startup/small", "factory-kaizen/propose", "fx-leverage/go"]) {
      const [view] = viewsOf(effectsOf(path));
      expect(view?.trouble).toBe(false);
    }
    expect(viewsOf(effectsOf("fx-leverage/go"))[0]?.probability).toBeCloseTo(0.3);
  });

  test("外れ側が悪い抽選は、上乗せの向きも逆にする", () => {
    const effects: Effect[] = [
      {
        type: "chance",
        probability: 0.6,
        odds: { flags: { テスト: 0.2 } },
        success: [],
        failure: [{ type: "happiness", amount: -1 }],
      },
    ];
    const [view] = viewsOf(effects);
    expect(view?.probability).toBeCloseTo(0.4);
    expect(view?.factors[0]?.max).toBeCloseTo(-0.2);
  });
});

describe("抽選の結果の言葉", () => {
  test("悪い枝が当たった側でも外れた側でも、起きたかどうかを出す", () => {
    const hit = effectsOf("illness/work");
    expect(outcomesText(hit, [true])).toBe("困ったことが起きた");
    expect(outcomesText(hit, [false])).toBe("困ったことは起きなかった");
    const miss = effectsOf("overseas-trip/none");
    expect(outcomesText(miss, [false])).toBe("困ったことが起きた");
    expect(outcomesText(miss, [true])).toBe("困ったことは起きなかった");
  });

  const nested: Effect[] = [
    {
      type: "chance",
      probability: 0.5,
      success: [
        {
          type: "chance",
          probability: 0.5,
          success: [{ type: "cash", amount: man(-1) }],
          failure: [],
        },
      ],
      failure: [],
    },
  ];

  test("入れ子の抽選は、進んだ枝だけを数える", () => {
    expect(outcomesText(nested, [true, false])).toBe(
      "1回目は当たり、2回目は困ったことは起きなかった",
    );
    expect(outcomesText(nested, [false])).toBe("外れ");
  });

  test("対応づけできないときは何も出さない", () => {
    expect(outcomesText(undefined, [true])).toBe("");
    expect(outcomesText(nested, [true])).toBe("");
    expect(outcomesText(nested, [false, true])).toBe("");
    expect(outcomesText(effectsOf("fx-leverage/go"), [])).toBe("");
  });
});

describe("積立の配分", () => {
  const zero = { bond: 0, worldIndex: 0, domesticIndex: 0, growthStock: 0 };

  test("すべて0のときは全世界株式だけを買うと案内する", () => {
    expect(allocationPercents(zero)).toEqual({ ...zero, worldIndex: 100 });
    expect(allocationHint(zero)).toContain("全世界株式インデックスだけを買います");
  });

  test("0でないときは割合に直す", () => {
    const allocation = { ...zero, bond: 1, growthStock: 3 };
    expect(allocationPercents(allocation)).toEqual({ ...zero, bond: 25, growthStock: 75 });
    expect(allocationHint(allocation)).toBe("合計から割合に直して使います。");
  });
});
