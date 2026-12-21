import { describe, expect, test } from "bun:test";
import {
  advance,
  applyAction,
  availableChoices,
  BOARD,
  type BoardPosition,
  canChooseLane,
  createGame,
  effectiveProbability,
  FORK_END,
  FORK_START,
  GameError,
  type GameState,
  LANES,
  LAP_LENGTH,
  oddsFactors,
  playGame,
  playStrategyTurn,
  SQUARE_KINDS,
  type SquareKind,
  STAGES,
  squareAt,
  stageOf,
} from "../src/index";

const steadyGroup = new Set<SquareKind>(["life", "expense", "risk"]);
const challengeGroup = new Set<SquareKind>(["career", "market", "trap", "bonus"]);

function visible(stage: (typeof STAGES)[number], lane: (typeof LANES)[number]): SquareKind[] {
  const squares: SquareKind[] = [];
  for (let index = 0; index < LAP_LENGTH; index++) {
    squares.push(squareAt({ stage, index, lane }));
  }
  return squares;
}

function fresh(seed = 1, endAge = 30): GameState {
  return createGame({ seed, endAge }, [{ id: "a", name: "A", education: "highSchool" }]);
}

function chooseAt(game: GameState, playerId: string, which: "first" | "last"): GameState {
  const choices = availableChoices(game, playerId);
  const choice = which === "first" ? choices[0] : choices[choices.length - 1];
  if (!choice) return game;
  return applyAction(game, { type: "choose", playerId, choiceId: choice.id });
}

function rollsFor(seed: number, which: "first" | "last", lane?: (typeof LANES)[number]): number[] {
  let game = createGame({ seed, endAge: 25 }, [{ id: "a", name: "A", education: "highSchool" }]);
  const rolls: number[] = [];
  while (!game.finished) {
    game = applyAction(
      game,
      lane ? { type: "roll", playerId: "a", lane } : { type: "roll", playerId: "a" },
    );
    const roll = game.lastRoll["a"];
    if (roll === undefined) throw new Error("サイコロの目がありません");
    rolls.push(roll);
    game = chooseAt(game, "a", which);
    game = applyAction(game, { type: "endYear" });
  }
  return rolls;
}

describe("盤面", () => {
  test("全エリアが1周24マスで、7種類がそろい、同じ種類が隣り合わない", () => {
    for (const stage of STAGES) {
      const area = BOARD[stage];
      expect(area.main).toHaveLength(LAP_LENGTH);
      expect(area.challenge).toHaveLength(FORK_END - FORK_START);
      for (const lane of LANES) {
        const squares = visible(stage, lane);
        expect(squares).toHaveLength(LAP_LENGTH);
        expect(new Set(squares).size).toBe(SQUARE_KINDS.length);
        for (let index = 0; index < LAP_LENGTH; index++) {
          expect(squares[index]).not.toBe(squares[(index + 1) % LAP_LENGTH]);
        }
      }
      const steadyFork = area.main.slice(FORK_START, FORK_END);
      const steadyCount = steadyFork.filter((kind) => steadyGroup.has(kind)).length;
      const challengeCount = area.challenge.filter((kind) => challengeGroup.has(kind)).length;
      const challengeSteady = area.challenge.filter((kind) => steadyGroup.has(kind)).length;
      const steadyChallenge = steadyFork.filter((kind) => challengeGroup.has(kind)).length;
      expect(steadyCount).toBeGreaterThan(challengeSteady);
      expect(challengeCount).toBeGreaterThan(steadyChallenge);
    }
  });

  test("進むと輪を一周し、分かれ道に入るときだけ道が変わる", () => {
    const origin: BoardPosition = { stage: "start", index: 0, lane: "steady" };
    expect(advance(origin, LAP_LENGTH, "challenge")).toEqual({
      stage: "start",
      index: 0,
      lane: "challenge",
    });
    expect(advance(origin, 4, "challenge")).toEqual({ stage: "start", index: 4, lane: "steady" });
    expect(canChooseLane(origin)).toBe(false);
    expect(canChooseLane({ ...origin, index: 2 })).toBe(true);
    expect(canChooseLane({ ...origin, index: 1 })).toBe(false);

    const gate: BoardPosition = { stage: "middle", index: FORK_START - 1, lane: "steady" };
    expect(canChooseLane(gate)).toBe(true);
    const entered = advance(gate, 1, "challenge");
    expect(entered).toEqual({ stage: "middle", index: FORK_START, lane: "challenge" });
    const inside = advance(entered, 2, "steady");
    expect(inside.lane).toBe("challenge");
    expect(inside.index).toBe(FORK_START + 2);
    expect(canChooseLane(inside)).toBe(false);

    const leaving = advance({ ...entered, index: FORK_END - 1 }, 1, "steady");
    expect(leaving).toEqual({ stage: "middle", index: FORK_END, lane: "challenge" });

    const wrapped = advance({ stage: "senior", index: 22, lane: "challenge" }, 4, "steady");
    expect(wrapped).toEqual({ stage: "senior", index: 2, lane: "challenge" });
  });
});

describe("サイコロとコマ", () => {
  test("同じ種と同じ操作から、同じ位置・同じイベントになる", () => {
    const run = (): { index: number; lane: string; eventId: string | null }[] => {
      let game = fresh(7, 24);
      const trace: { index: number; lane: string; eventId: string | null }[] = [];
      while (!game.finished) {
        game = applyAction(game, { type: "roll", playerId: "a", lane: "challenge" });
        const position = game.positions["a"];
        if (!position) throw new Error("位置がありません");
        trace.push({
          index: position.index,
          lane: position.lane,
          eventId: game.pending["a"]?.eventId ?? null,
        });
        game = chooseAt(game, "a", "first");
        game = applyAction(game, { type: "endYear" });
      }
      return trace;
    };
    expect(run()).toEqual(run());
  });

  test("違う選択をしても、サイコロの目は同じ", () => {
    expect(rollsFor(8, "first")).toEqual(rollsFor(8, "last"));
    expect(rollsFor(8, "first", "steady")).toEqual(rollsFor(8, "last", "challenge"));
  });

  test("1年に2回は振れない", () => {
    let game = fresh(3);
    game = applyAction(game, { type: "roll", playerId: "a" });
    expect(game.lastRoll["a"]).toBeGreaterThanOrEqual(1);
    expect(game.lastRoll["a"]).toBeLessThanOrEqual(6);
    expect(() => applyAction(game, { type: "roll", playerId: "a" })).toThrow(GameError);
    game = chooseAt(game, "a", "first");
    expect(game.pending["a"]).toBeNull();
    expect(() => applyAction(game, { type: "roll", playerId: "a" })).toThrow(GameError);
  });

  test("land はコマを動かさない", () => {
    const game = fresh(4);
    const before = game.positions["a"];
    const next = applyAction(game, { type: "land", playerId: "a", square: "life" });
    expect(next.positions["a"]).toEqual(before);
    expect(next.pending["a"]?.square).toBe("life");
  });

  test("年代が変わると次のエリアの0番へ移り、終わった年は移さない", () => {
    let game = createGame({ seed: 2, endAge: 30 }, [
      { id: "a", name: "A", education: "highSchool" },
    ]);
    for (let year = 0; year < 5; year++) {
      game = applyAction(game, { type: "roll", playerId: "a", lane: "challenge" });
      game = chooseAt(game, "a", "first");
      game = applyAction(game, { type: "endYear" });
    }
    expect(game.players[0]?.age).toBe(23);
    expect(game.finished).toBe(false);
    expect(game.positions["a"]).toEqual({ stage: "twenties", index: 0, lane: "steady" });

    const ended = playGame(2, [{ id: "a", strategy: "highRisk" }], 22);
    expect(ended.finished).toBe(true);
    expect(ended.players[0]?.age).toBe(23);
    expect(ended.positions["a"]?.stage).toBe("start");
  });

  test("不正な道と、数でない金額は拒否する", () => {
    const game = fresh(5);
    expect(() =>
      applyAction(game, { type: "roll", playerId: "a", lane: "side" as "steady" }),
    ).toThrow(GameError);
    expect(() =>
      applyAction(game, { type: "setPlan", playerId: "a", plan: { monthlyInvest: Number.NaN } }),
    ).toThrow(GameError);
    expect(() =>
      applyAction(game, {
        type: "setPlan",
        playerId: "a",
        plan: { monthlyDeposit: Number.POSITIVE_INFINITY },
      }),
    ).toThrow(GameError);
    expect(() =>
      applyAction(game, {
        type: "setPlan",
        playerId: "a",
        plan: { allocation: { bond: -1, worldIndex: 1, domesticIndex: 0, growthStock: 0 } },
      }),
    ).toThrow(GameError);
    expect(() =>
      applyAction(game, {
        type: "trade",
        playerId: "a",
        trades: [{ side: "buy", account: "taxable", asset: "worldIndex", amount: Number.NaN }],
      }),
    ).toThrow(GameError);

    const rounded = applyAction(game, {
      type: "setPlan",
      playerId: "a",
      plan: { monthlyInvest: 100.4, monthlyDeposit: 200.5 },
    });
    expect(rounded.players[0]?.plan.monthlyInvest).toBe(100);
    expect(rounded.players[0]?.plan.monthlyDeposit).toBe(201);
    const cash = rounded.players[0]?.cash ?? 0;
    const bought = applyAction(rounded, {
      type: "trade",
      playerId: "a",
      trades: [{ side: "buy", account: "taxable", asset: "worldIndex", amount: 1000.6 }],
    });
    expect(bought.players[0]?.cash).toBe(cash - 1001);
  });
});

describe("成功の見込みの内訳", () => {
  test("上乗せの合計が、成功の見込みと一致する", () => {
    const game = fresh(6);
    const player = game.players[0];
    if (!player) throw new Error("プレイヤーがいません");
    const person = structuredClone(player);
    person.career.level = 4;
    person.flags.push("side-work");
    const odds = {
      perLevel: 0.08,
      flags: { "side-work": 0.1, prepared: 0.05 },
      news: { boom: -0.1, crisis: 0.15 },
      buffer: 0.1,
    } as const;
    const marketYear = game.market[0];
    if (!marketYear) throw new Error("市場がありません");
    const news = { ...marketYear, regime: "boom" as const };
    const price = news.priceIndex;
    const factors = oddsFactors(person, news, price, odds);
    expect(factors.map((factor) => factor.kind)).toEqual([
      "level",
      "preparation",
      "news",
      "buffer",
    ]);
    const level = factors[0];
    const preparation = factors[1];
    expect(level?.label).toBe("職業のレベル");
    expect(level?.delta).toBeCloseTo(0.08 * 3);
    expect(level?.max).toBeCloseTo(0.08 * 5);
    expect(preparation?.label).toBe("準備してきたこと");
    expect(preparation?.delta).toBeCloseTo(0.1);
    expect(preparation?.max).toBeCloseTo(0.15);
    expect(factors.some((factor) => factor.label.includes("side-work"))).toBe(false);
    const base = 0.4;
    const raw = base + factors.reduce((sum, factor) => sum + factor.delta, 0);
    expect(raw).toBeGreaterThan(0.02);
    expect(raw).toBeLessThan(0.95);
    expect(effectiveProbability(person, news, price, base, odds)).toBeCloseTo(raw);
  });
});

describe("自動プレイ", () => {
  test("最後まで進み、最終年を除いて位置が年代と合う", () => {
    const players = [
      { id: "a", strategy: "steady" },
      { id: "b", strategy: "skilled" },
    ] as const;
    const finished = playGame(4, [...players], 36);
    expect(finished.finished).toBe(true);
    for (const player of finished.players) {
      expect(finished.positions[player.id]?.stage).toBe(stageOf(finished.config.endAge));
    }

    const initial = createGame(
      { seed: 4, endAge: 36 },
      players.map((player) => ({
        id: player.id,
        name: player.id,
        education: "university" as const,
      })),
    );
    const snapshot = JSON.stringify(initial);
    let game = initial;
    while (!game.finished) {
      for (const player of players) {
        const age = game.players.find((item) => item.id === player.id)?.age;
        game = playStrategyTurn(game, player.id, player.strategy);
        expect(game.positions[player.id]?.stage).toBe(stageOf(age ?? 0));
      }
      game = applyAction(game, { type: "endYear" });
      if (!game.finished) {
        for (const player of game.players) {
          expect(game.positions[player.id]?.stage).toBe(stageOf(player.age));
        }
      }
    }
    expect(JSON.stringify(initial)).toBe(snapshot);
  });

  test("1年分を進めても、元の状態は変わらない", () => {
    const game = fresh(9, 40);
    const before = JSON.stringify(game);
    const next = playStrategyTurn(game, "a", "steady");
    expect(JSON.stringify(game)).toBe(before);
    expect(next.yearIndex).toBe(game.yearIndex);
    expect(next.lastRoll["a"]).toBeGreaterThanOrEqual(1);
  });
});
