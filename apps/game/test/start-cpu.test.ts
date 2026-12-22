import { describe, expect, test } from "bun:test";
import { cpuFieldsForCount } from "../src/screens/start";
import { AUTO_JOB } from "../src/session";

describe("CPUの初期の方針", () => {
  test("入力がまだないときは、1人目から順に初期の方針になる", () => {
    expect(cpuFieldsForCount(3, [])).toEqual([
      { strategy: "steady", jobId: AUTO_JOB },
      { strategy: "highRisk", jobId: AUTO_JOB },
      { strategy: "skilled", jobId: AUTO_JOB },
    ]);
    expect(cpuFieldsForCount(2, []).map((cpu) => cpu.strategy)).toEqual(["steady", "highRisk"]);
  });

  test("人数を変えても、すでにある入力の選び直しは残る", () => {
    const kept = cpuFieldsForCount(3, [
      { strategy: "cashOnly", jobId: "teacher" },
      { strategy: "skilled", jobId: AUTO_JOB },
    ]);
    expect(kept).toEqual([
      { strategy: "cashOnly", jobId: "teacher" },
      { strategy: "skilled", jobId: AUTO_JOB },
      { strategy: "skilled", jobId: AUTO_JOB },
    ]);
  });
});
