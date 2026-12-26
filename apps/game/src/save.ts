import {
  ACCOUNTS,
  ASSET_IDS,
  findEvent,
  findJob,
  type GameState,
  HAPPINESS_FACTORS,
  INVEST_ASSET_IDS,
  isPensionStartAge,
  LANES,
  LIVING_LABEL,
  LOAN_LABEL,
  MAX_JOB_LEVEL,
  type PlayerState,
  pensionDeferredMonths,
  REGIMES,
  RULES_2026,
  RULESETS,
  SQUARE_KINDS,
  STAGES,
  STRATEGIES,
  STUDY_LABEL,
  type YearReport,
} from "@life/engine";
import { HUMAN_ID, type Session } from "./session";

export const SAVE_KEY = "life:save";

const EDUCATIONS = ["highSchool", "vocational", "university"];
const CAREER_STATUSES = ["student", "employed", "retired"];
const HOUSING_KINDS = ["parents", "rent", "own"];
const RATE_TYPES = ["fixed", "variable"];

type Guard = (value: unknown) => boolean;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function isOptionalNumber(value: unknown): boolean {
  return value === undefined || isFiniteNumber(value);
}

function isOneOf(value: unknown, list: readonly string[]): boolean {
  return isString(value) && list.includes(value);
}

function isKeyOf(value: unknown, table: object): boolean {
  return isString(value) && Object.hasOwn(table, value);
}

function isArrayOf(value: unknown, guard: Guard): boolean {
  return Array.isArray(value) && value.every((item) => guard(item));
}

/** value がオブジェクトで、keys の値がすべて guard を満たすか */
function hasAll(
  value: unknown,
  keys: readonly string[],
  guard: Guard,
): value is Record<string, unknown> {
  return isRecord(value) && keys.every((key) => guard(value[key]));
}

function isPosition(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isOneOf(value["stage"], STAGES) &&
    isFiniteNumber(value["index"]) &&
    isOneOf(value["lane"], LANES)
  );
}

function isHolding(value: unknown): boolean {
  return hasAll(value, ["value", "cost"], isFiniteNumber);
}

function isAccountPositions(value: unknown): boolean {
  return hasAll(value, INVEST_ASSET_IDS, isHolding);
}

function isPortfolio(value: unknown): boolean {
  if (!isRecord(value) || !isFiniteNumber(value["deposit"])) return false;
  const nisaKeys: (keyof PlayerState["portfolio"]["nisa"])[] = [
    "year",
    "tsumitateUsed",
    "growthUsed",
    "freedThisYear",
    "growthFreedThisYear",
  ];
  return (
    hasAll(value["positions"], ACCOUNTS, isAccountPositions) &&
    hasAll(value["flows"], ["bought", "soldNet"], isFiniteNumber) &&
    hasAll(value["nisa"], nisaKeys, isFiniteNumber)
  );
}

function isLoan(value: unknown): boolean {
  if (!hasAll(value, ["balance", "rate", "yearsLeft"], isFiniteNumber)) return false;
  return (
    isString(value["id"]) &&
    isKeyOf(value["kind"], LOAN_LABEL) &&
    isOneOf(value["rateType"], RATE_TYPES) &&
    isOptionalNumber(value["fixedPayment"]) &&
    isOptionalNumber(value["graceUntilAge"])
  );
}

function isJobId(value: unknown): boolean {
  return isString(value) && findJob(value) !== undefined;
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function isCareer(value: unknown, age: number): boolean {
  const numbers: (keyof PlayerState["career"])[] = [
    "level",
    "exp",
    "personal",
    "wageIndex",
    "jobChangedAt",
    "gross",
    "graduateAge",
    "employeeMonths",
    "earningsTotal",
    "retireAge",
  ];
  if (!hasAll(value, numbers, isFiniteNumber)) return false;
  const level = value["level"];
  const started = value["pensionStartedAt"];
  const lastUnpaid = value["lastUnpaidAge"];
  const paid = value["pensionPaidMonths"];
  const deferred = value["pensionDeferredAges"];
  const unpaid = value["pensionUnpaidMonths"];
  const { basicFullMonths, contributionStartAge, contributionEndAge, earliestStartAge } =
    RULES_2026.pension;
  return (
    isOneOf(value["status"], CAREER_STATUSES) &&
    isOneOf(value["education"], EDUCATIONS) &&
    isJobId(value["jobId"]) &&
    isIntegerInRange(paid, 0, basicFullMonths) &&
    Array.isArray(deferred) &&
    deferred.every((ageAtDeferral) =>
      isIntegerInRange(ageAtDeferral, contributionStartAge, Math.min(age, contributionEndAge - 1)),
    ) &&
    new Set(deferred).size === deferred.length &&
    isIntegerInRange(unpaid, 0, basicFullMonths) &&
    paid + pensionDeferredMonths(deferred) + unpaid <= basicFullMonths &&
    (lastUnpaid === null ||
      isIntegerInRange(lastUnpaid, contributionStartAge, Math.min(age, contributionEndAge - 1))) &&
    (started === null || isIntegerInRange(started, earliestStartAge, age)) &&
    isOneOf(value["studentPension"], ["deferred", "unpaid"]) &&
    typeof level === "number" &&
    Number.isInteger(level) &&
    level >= 1 &&
    level <= MAX_JOB_LEVEL
  );
}

function isFamily(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isBoolean(value["married"]) &&
    isFiniteNumber(value["spouseGross"]) &&
    isArrayOf(value["childAges"], isFiniteNumber)
  );
}

function isHousing(value: unknown): boolean {
  if (!hasAll(value, ["rent", "homeValue"], isFiniteNumber)) return false;
  return isOneOf(value["kind"], HOUSING_KINDS);
}

function isInsurance(value: unknown): boolean {
  const keys: (keyof PlayerState["insurance"])[] = [
    "medical",
    "life",
    "fire",
    "heavy",
    "liability",
    "earthquake",
  ];
  return hasAll(value, keys, isBoolean);
}

function isStream(value: unknown): boolean {
  if (!hasAll(value, ["amount", "yearsLeft"], isFiniteNumber)) return false;
  return isString(value["id"]) && isString(value["label"]);
}

function isPlan(value: unknown): boolean {
  if (!hasAll(value, ["monthlyInvest", "monthlyDeposit"], isFiniteNumber)) return false;
  return (
    isKeyOf(value["living"], LIVING_LABEL) &&
    isKeyOf(value["study"], STUDY_LABEL) &&
    isBoolean(value["useNisa"]) &&
    isPensionStartAge(value["pensionStartAge"], RULES_2026) &&
    hasAll(value["allocation"], INVEST_ASSET_IDS, isFiniteNumber)
  );
}

function isStats(value: unknown): boolean {
  const keys: (keyof PlayerState["stats"])[] = [
    "taxPaid",
    "interestPaid",
    "scamLoss",
    "forcedSales",
    "revolvingYears",
    "speculationGain",
  ];
  return hasAll(value, keys, isFiniteNumber);
}

function isReport(value: unknown): boolean {
  const numbers: (keyof YearReport)[] = [
    "yearIndex",
    "age",
    "income",
    "expenses",
    "loanPayments",
    "invested",
    "investmentGain",
    "taxes",
    "cash",
    "financialAssets",
    "debt",
    "netWorth",
    "realNetWorth",
    "livingCost",
    "lifestyle",
    "happiness",
    "jobLevel",
    "gross",
  ];
  if (!hasAll(value, numbers, isFiniteNumber)) return false;
  return (
    isString(value["regime"]) &&
    isJobId(value["jobId"]) &&
    isArrayOf(value["notes"], isString) &&
    isArrayOf(
      value["happinessFactors"],
      (factor) =>
        isRecord(factor) &&
        isOneOf(factor["id"], HAPPINESS_FACTORS) &&
        isFiniteNumber(factor["amount"]),
    )
  );
}

function isPlayer(value: unknown): value is { id: string } {
  const numbers: (keyof PlayerState)[] = [
    "age",
    "cash",
    "lifestyle",
    "happiness",
    "happinessFromEvents",
    "nextLoanId",
  ];
  if (!hasAll(value, numbers, isFiniteNumber)) return false;
  return (
    isString(value["id"]) &&
    isString(value["name"]) &&
    isPortfolio(value["portfolio"]) &&
    isArrayOf(value["loans"], isLoan) &&
    isFiniteNumber(value["age"]) &&
    isCareer(value["career"], value["age"]) &&
    isFamily(value["family"]) &&
    isHousing(value["housing"]) &&
    isInsurance(value["insurance"]) &&
    isArrayOf(value["streams"], isStream) &&
    isPlan(value["plan"]) &&
    isArrayOf(value["flags"], isString) &&
    isArrayOf(value["lessons"], isString) &&
    isStats(value["stats"]) &&
    isArrayOf(value["history"], isReport)
  );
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

function isPending(value: unknown): boolean {
  if (value === null) return true;
  if (!isRecord(value)) return false;
  const eventId = value["eventId"];
  return (
    isString(eventId) && findEvent(eventId) !== undefined && isOneOf(value["square"], SQUARE_KINDS)
  );
}

/** プレイヤーIDごとの表（コマの位置、サイコロ、待っているイベント、出た目） */
function hasPlayerTables(game: Record<string, unknown>, ids: readonly string[]): boolean {
  const { positions, diceState, pending, lastRoll } = game as Partial<GameState>;
  if (!isRecord(positions) || !isRecord(diceState)) return false;
  if (!isRecord(pending) || !isRecord(lastRoll)) return false;
  return (
    ids.every(
      (id) => isPosition(positions[id]) && isFiniteNumber(diceState[id]) && isPending(pending[id]),
    ) && Object.values(lastRoll).every((roll) => isFiniteNumber(roll))
  );
}

function isMarketYear(value: unknown): boolean {
  if (!hasAll(value, ["index", "inflation", "policyRate", "priceIndex"], isFiniteNumber)) {
    return false;
  }
  return isOneOf(value["regime"], REGIMES) && hasAll(value["returns"], ASSET_IDS, isFiniteNumber);
}

function isResolved(value: unknown): boolean {
  if (!hasAll(value, ["playerId", "eventId", "choiceId", "lesson"], isString)) return false;
  return (
    isFiniteNumber(value["yearIndex"]) &&
    isArrayOf(value["notes"], isString) &&
    isArrayOf(value["outcomes"], isBoolean)
  );
}

function isConfig(value: unknown): boolean {
  if (!hasAll(value, ["seed", "startAge", "endAge"], isFiniteNumber)) return false;
  return isKeyOf(value["rules"], RULESETS);
}

/** 今の年の市場があるか。終了後は、年の番号が市場の長さと同じになる。 */
function hasMarket(game: Record<string, unknown>): boolean {
  const { market, yearIndex, finished } = game;
  if (!Array.isArray(market) || !market.every((year) => isMarketYear(year))) return false;
  if (typeof yearIndex !== "number" || !Number.isInteger(yearIndex) || yearIndex < 0) return false;
  if (!isBoolean(finished)) return false;
  return finished ? yearIndex <= market.length : yearIndex < market.length;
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
  return (
    hasPlayerTables(value, ids) &&
    hasMarket(value) &&
    isFiniteNumber(value["rngState"]) &&
    isArrayOf(value["resolved"], isResolved) &&
    isConfig(value["config"])
  );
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
