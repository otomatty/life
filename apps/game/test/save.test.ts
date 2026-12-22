import { describe, expect, test } from "bun:test";
import { availableChoices } from "@life/engine";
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
    const storage = new MemoryStorage();
    expect(saveSession(storage, original)).toBe(true);
    const loaded = loadSession(storage);
    if (loaded === null) throw new Error("セーブを読めません");
    expect(JSON.stringify(loaded.game)).toBe(JSON.stringify(original.game));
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
