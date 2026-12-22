import { findJob, LANES, STAGES, STRATEGIES } from "@life/engine";
import { HUMAN_ID, type Session } from "./session";

export const SAVE_KEY = "life:save";

const EDUCATIONS = ["highSchool", "vocational", "university"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPosition(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value["stage"] === "string" &&
    (STAGES as readonly string[]).includes(value["stage"]) &&
    isFiniteNumber(value["index"]) &&
    typeof value["lane"] === "string" &&
    (LANES as readonly string[]).includes(value["lane"])
  );
}

function isPlayer(value: unknown): value is { id: string } {
  if (!isRecord(value)) return false;
  if (typeof value["id"] !== "string" || typeof value["name"] !== "string") return false;
  if (!isFiniteNumber(value["age"]) || !isFiniteNumber(value["cash"])) return false;
  if (!isFiniteNumber(value["happiness"])) return false;
  if (!isRecord(value["career"]) || typeof value["career"]["jobId"] !== "string") return false;
  if (!findJob(value["career"]["jobId"])) return false;
  if (!isFiniteNumber(value["career"]["level"])) return false;
  if (typeof value["career"]["status"] !== "string") return false;
  if (!isRecord(value["plan"]) || !isRecord(value["portfolio"])) return false;
  if (!Array.isArray(value["loans"]) || !Array.isArray(value["history"])) return false;
  if (!Array.isArray(value["flags"])) return false;
  return true;
}

function isSetup(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (typeof value["name"] !== "string" || typeof value["jobId"] !== "string") return false;
  if (!findJob(value["jobId"])) return false;
  if (!isFiniteNumber(value["seed"])) return false;
  if (value["education"] !== undefined) {
    if (typeof value["education"] !== "string") return false;
    if (!EDUCATIONS.includes(value["education"])) return false;
  }
  if (!Array.isArray(value["cpus"]) || value["cpus"].length > 3) return false;
  for (const cpu of value["cpus"]) {
    if (!isRecord(cpu)) return false;
    if (typeof cpu["strategy"] !== "string" || typeof cpu["jobId"] !== "string") return false;
    if (!STRATEGIES[cpu["strategy"]] || !findJob(cpu["jobId"])) return false;
  }
  return true;
}

function isGame(value: unknown, cpuCount: number): boolean {
  if (!isRecord(value) || value["version"] !== 1) return false;
  const players = value["players"];
  if (!Array.isArray(players) || players.length !== cpuCount + 1) return false;
  if (!players.every((player) => isPlayer(player))) return false;
  const ids = players.map((player) => player.id);
  if (ids[0] !== HUMAN_ID) return false;
  for (let index = 0; index < cpuCount; index++) {
    if (ids[index + 1] !== `cpu${index + 1}`) return false;
  }
  const positions = value["positions"];
  const diceState = value["diceState"];
  const pendingMap = value["pending"];
  const lastRoll = value["lastRoll"];
  if (!isRecord(positions) || !isRecord(diceState)) return false;
  if (!isRecord(pendingMap) || !isRecord(lastRoll)) return false;
  for (const id of ids) {
    if (!isPosition(positions[id])) return false;
    if (!isFiniteNumber(diceState[id])) return false;
    const pending = pendingMap[id];
    if (pending !== null && !isRecord(pending)) return false;
    if (
      isRecord(pending) &&
      (typeof pending["eventId"] !== "string" || typeof pending["square"] !== "string")
    ) {
      return false;
    }
  }
  for (const roll of Object.values(lastRoll)) {
    if (!isFiniteNumber(roll)) return false;
  }
  if (!isFiniteNumber(value["yearIndex"]) || typeof value["finished"] !== "boolean") return false;
  if (!isFiniteNumber(value["rngState"])) return false;
  if (!Array.isArray(value["market"]) || value["market"].length === 0) return false;
  if (!Array.isArray(value["resolved"])) return false;
  if (!isRecord(value["config"])) return false;
  return true;
}

function isSession(value: unknown): value is Session {
  if (!isRecord(value) || value["saveVersion"] !== 1) return false;
  if (!isSetup(value["setup"])) return false;
  const setup = value["setup"];
  if (!isRecord(setup) || !Array.isArray(setup["cpus"])) return false;
  return isGame(value["game"], setup["cpus"].length);
}

/** 壊れている・版が違う・読み出しに失敗したときは null。古いデータは使わない。 */
export function loadSession(storage: Storage): Session | null {
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isSession(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** 保存できたか。容量不足や使えないストレージでも例外は出さない。 */
export function saveSession(storage: Storage, session: Session): boolean {
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}

export function clearSession(storage: Storage): void {
  try {
    storage.removeItem(SAVE_KEY);
  } catch {
    // 消せなくても、プレイはそのまま続ける。
  }
}
