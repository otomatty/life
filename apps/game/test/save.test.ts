import { describe, expect, test } from "bun:test";
import { applyEffects, availableChoices, eventContext, Rng } from "@life/engine";
import { clearSession, loadSession, SAVE_KEY, saveSession } from "../src/save";
import { act, finishYear, HUMAN_ID, phaseOf, type Session, startSession } from "../src/session";

class MemoryStorage implements Storage {
  #items = new Map<string, string>();

  get length(): number {
    return this.#items.size;
  }

  clear(): void {
    this.#items.clear();
  }

  getItem(key: string): string | null {
    return this.#items.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.#items.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.#items.delete(key);
  }

  setItem(key: string, value: string): void {
    this.#items.set(key, value);
  }
}

class ThrowingStorage implements Storage {
  get length(): number {
    throw new Error("使えない");
  }

  clear(): void {
    throw new Error("使えない");
  }

  getItem(): string | null {
    throw new Error("使えない");
  }

  key(): string | null {
    throw new Error("使えない");
  }

  removeItem(): void {
    throw new Error("使えない");
  }

  setItem(): void {
    throw new Error("容量不足");
  }
}

function playYear(session: Session): Session {
  let next = act(session, {
    type: "setPlan",
    playerId: HUMAN_ID,
    plan: {
      living: "standard",
      study: "none",
      monthlyInvest: 0,
      monthlyDeposit: 0,
      useNisa: false,
    },
  });
  next = act(next, { type: "roll", playerId: HUMAN_ID, lane: "steady" });
  if (phaseOf(next) === "event") {
    const choice = availableChoices(next.game, HUMAN_ID)[0];
    if (!choice) throw new Error("選択肢がありません");
    next = act(next, { type: "choose", playerId: HUMAN_ID, choiceId: choice.id });
  }
  return finishYear(next);
}

function sample(): Session {
  return startSession({
    name: "保存",
    jobId: "office",
    education: "university",
    seed: 99,
    cpus: [{ strategy: "steady", jobId: "nurse" }],
  });
}

describe("save", () => {
  test("保存して読み込むと、続きが同じ結果になる", () => {
    let original = playYear(sample());
    original = playYear(original);
    const player = original.game.players[0];
    if (!player) throw new Error("プレイヤーがいません");
    applyEffects(player, [{ type: "happiness", amount: 1.25 }], {
      ...eventContext(original.game),
      rng: new Rng(1),
    });
    const storage = new MemoryStorage();
    expect(saveSession(storage, original)).toBe(true);
    const loaded = loadSession(storage);
    if (loaded === null) throw new Error("セーブを読めません");
    expect(JSON.stringify(loaded.game)).toBe(JSON.stringify(original.game));
    expect(loaded.game.players[0]?.happinessFromEvents).toBe(1.25);
    const left = playYear(original);
    const right = playYear(loaded);
    expect(JSON.stringify(right.game)).toBe(JSON.stringify(left.game));
    expect(right.game.players[0]?.history.length).toBe(3);
  });

  test("出来事の途中でも、同じ選択なら結果が同じ", () => {
    let original = act(sample(), {
      type: "setPlan",
      playerId: HUMAN_ID,
      plan: { living: "frugal" },
    });
    original = act(original, { type: "roll", playerId: HUMAN_ID, lane: "steady" });
    const storage = new MemoryStorage();
    expect(saveSession(storage, original)).toBe(true);
    const loaded = loadSession(storage);
    if (loaded === null) throw new Error("セーブを読めません");
    expect(phaseOf(original)).toBe("event");
    const choice = availableChoices(original.game, HUMAN_ID)[0];
    if (!choice) throw new Error("選択肢がありません");
    const left = act(original, { type: "choose", playerId: HUMAN_ID, choiceId: choice.id });
    const right = act(loaded, { type: "choose", playerId: HUMAN_ID, choiceId: choice.id });
    expect(JSON.stringify(right.game)).toBe(JSON.stringify(left.game));
  });

  test("壊れたJSON、違う版、形の違うデータは読み込まない", () => {
    const storage = new MemoryStorage();
    const session = sample();
    saveSession(storage, session);
    storage.setItem(SAVE_KEY, "{");
    expect(loadSession(storage)).toBeNull();

    storage.setItem(SAVE_KEY, JSON.stringify({ ...session, saveVersion: 2 }));
    expect(loadSession(storage)).toBeNull();

    const wrongGame = JSON.parse(JSON.stringify(session)) as { game: { version: number } };
    wrongGame.game.version = 2;
    storage.setItem(SAVE_KEY, JSON.stringify(wrongGame));
    expect(loadSession(storage)).toBeNull();

    storage.setItem(
      SAVE_KEY,
      JSON.stringify({ saveVersion: 1, setup: session.setup, game: { version: 1 } }),
    );
    expect(loadSession(storage)).toBeNull();
  });

  test("必須の項目が欠けたり、配列の中身が壊れていたら読み込まない", () => {
    let session = playYear(playYear(sample()));
    session = act(session, { type: "roll", playerId: HUMAN_ID, lane: "steady" });
    const storage = new MemoryStorage();
    /** game の中の path の値を差し替えて読み込む。undefined は項目が消えるのと同じ。 */
    const loads = (path: string, value: unknown): boolean => {
      const copy = JSON.parse(JSON.stringify(session)) as { game: unknown };
      const keys = path.split(".");
      const last = keys.pop() ?? "";
      let target = copy.game as Record<string, unknown>;
      for (const key of keys) target = target[key] as Record<string, unknown>;
      target[last] = value;
      storage.setItem(SAVE_KEY, JSON.stringify(copy));
      return loadSession(storage) !== null;
    };
    expect(loads("finished", false)).toBe(true);
    expect(loads("players.0.career.pensionDeferredAges", [20])).toBe(true);
    const broken: [string, unknown][] = [
      ["players.0.lessons", undefined],
      ["players.0.plan.allocation.bond", undefined],
      ["players.0.portfolio.positions.growth", undefined],
      ["players.0.portfolio.nisa.year", undefined],
      ["players.0.career.wageIndex", undefined],
      ["players.0.plan.pensionStartAge", undefined],
      ["players.0.plan.pensionStartAge", 75.5],
      ["players.0.career.pensionPaidMonths", undefined],
      ["players.0.career.pensionPaidMonths", -12],
      ["players.0.career.pensionDeferredAges", undefined],
      ["players.0.career.pensionDeferredAges", "24"],
      ["players.0.career.pensionDeferredAges", ["20"]],
      ["players.0.career.pensionDeferredAges", [19]],
      ["players.0.career.pensionDeferredAges", [20, 20]],
      ["players.0.career.pensionDeferredAges", [20.5]],
      ["players.0.career.pensionDeferredAges", [21]],
      ["players.0.career.pensionUnpaidMonths", undefined],
      ["players.0.career.pensionUnpaidMonths", 481],
      ["players.0.career.lastUnpaidAge", undefined],
      ["players.0.career.lastUnpaidAge", 60],
      ["players.0.career.studentPension", undefined],
      ["players.0.career.studentPension", "paid"],
      ["players.0.career.pensionStartedAt", undefined],
      ["players.0.career.pensionStartedAt", 55],
      ["players.0.insurance.liability", undefined],
      ["players.1.stats", undefined],
      ["players.0.streams", undefined],
      ["players.0.loans", [null]],
      ["players.0.flags", [1]],
      ["players.0.happinessFromEvents", undefined],
      ["players.0.happinessFromEvents", "1"],
      ["players.0.history.0", {}],
      ["players.0.history.0.happinessFactors", undefined],
      ["players.0.history.0.happinessFactors", [{ id: "unknown", amount: 1 }]],
      ["players.0.history.0.happinessFactors", [{ id: "event" }]],
      ["players.0.history.0.happinessFactors", [{ id: "event", amount: "1" }]],
      ["players.0.family.childAges", ["3"]],
      ["market.0", null],
      ["resolved", [{ eventId: 1 }]],
      [`pending.${HUMAN_ID}`, { eventId: "no-such-event", square: "life" }],
      ["yearIndex", 999],
      ["config.rules", "constructor"],
    ];
    for (const [path, value] of broken) expect([path, loads(path, value)]).toEqual([path, false]);
  });

  test("納付・猶予・未納の合計が480か月を超えるセーブは読み込まない", () => {
    const session = sample();
    const p = session.game.players[0];
    if (!p) throw new Error("プレイヤーがいません");
    p.age = 59;
    p.career.pensionPaidMonths = 456;
    p.career.pensionDeferredAges = [20];
    p.career.pensionUnpaidMonths = 12;
    const storage = new MemoryStorage();
    saveSession(storage, session);
    expect(loadSession(storage)).not.toBeNull();
    p.career.pensionDeferredAges.push(21);
    saveSession(storage, session);
    expect(loadSession(storage)).toBeNull();
    p.age = 60;
    p.career.pensionDeferredAges = [60];
    saveSession(storage, session);
    expect(loadSession(storage)).toBeNull();
  });

  test("幸福度の内訳に有限でない数があるセーブは読み込まない", () => {
    const session = playYear(sample());
    const report = session.game.players[0]?.history[0];
    if (!report) throw new Error("決算の記録がありません");
    report.happinessFactors = [{ id: "event", amount: 123.456 }];
    const storage = new MemoryStorage();
    expect(saveSession(storage, session)).toBe(true);
    const saved = storage.getItem(SAVE_KEY);
    if (!saved) throw new Error("セーブがありません");
    expect(loadSession(storage)).not.toBeNull();
    storage.setItem(SAVE_KEY, saved.replace('"amount":123.456', '"amount":1e400'));
    expect(loadSession(storage)).toBeNull();
  });

  test("70歳の終了まで、どの時点のセーブも読み込める", () => {
    const storage = new MemoryStorage();
    const check = (session: Session): void => {
      saveSession(storage, session);
      expect(loadSession(storage)).not.toBeNull();
    };
    for (const [seed, jobId] of [
      [1, "athlete"],
      [2, "office"],
      [3, "doctor"],
    ] as const) {
      let session = startSession({
        name: "通し",
        jobId,
        seed,
        cpus: [
          { strategy: "steady", jobId: "auto" },
          { strategy: "highRisk", jobId: "auto" },
          { strategy: "panic", jobId: "auto" },
        ],
      });
      check(session);
      while (!session.game.finished) {
        session = act(session, {
          type: "setPlan",
          playerId: HUMAN_ID,
          plan: { monthlyInvest: 10_000, useNisa: true },
        });
        session = act(session, { type: "roll", playerId: HUMAN_ID, lane: "challenge" });
        check(session);
        if (phaseOf(session) === "event") {
          const choice = availableChoices(session.game, HUMAN_ID)[0];
          if (!choice) throw new Error("選択肢がありません");
          session = act(session, { type: "choose", playerId: HUMAN_ID, choiceId: choice.id });
          check(session);
        }
        session = finishYear(session);
        check(session);
      }
    }
  }, 60_000);

  test("例外を投げるストレージでも落ちない", () => {
    const storage = new ThrowingStorage();
    const session = sample();
    expect(loadSession(storage)).toBeNull();
    expect(saveSession(storage, session)).toBe(false);
    expect(() => clearSession(storage)).not.toThrow();
  });

  test("消した記録は読み込めない", () => {
    const storage = new MemoryStorage();
    saveSession(storage, sample());
    clearSession(storage);
    expect(loadSession(storage)).toBeNull();
  });
});
