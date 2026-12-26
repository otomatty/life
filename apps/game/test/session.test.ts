import { describe, expect, test } from "bun:test";
import { availableChoices, estimatedTuition, jobById, man } from "@life/engine";
import {
  AUTO_JOB,
  act,
  finishYear,
  HUMAN_ID,
  humanPlayer,
  phaseOf,
  type Session,
  startSession,
} from "../src/session";

function playYear(session: Session): Session {
  expect(phaseOf(session)).toBe("plan");
  let next = act(session, {
    type: "setPlan",
    playerId: HUMAN_ID,
    plan: {
      living: "frugal",
      study: "none",
      monthlyInvest: 0,
      monthlyDeposit: 0,
      useNisa: false,
    },
  });
  next = act(next, { type: "roll", playerId: HUMAN_ID, lane: "steady" });
  const phase = phaseOf(next);
  expect(phase === "event" || phase === "result").toBe(true);
  if (phase === "event") {
    const choice = availableChoices(next.game, HUMAN_ID)[0];
    if (!choice) throw new Error("選択肢がありません");
    next = act(next, { type: "choose", playerId: HUMAN_ID, choiceId: choice.id });
    expect(phaseOf(next)).toBe("result");
  }
  return finishYear(next);
}

describe("session", () => {
  test("名前は空ならあなた、12文字で切る", () => {
    const empty = startSession({ name: "   ", jobId: "office", seed: 1, cpus: [] });
    expect(humanPlayer(empty).name).toBe("あなた");
    const long = startSession({
      name: "あいうえおかきくけこさしす",
      jobId: "office",
      seed: 1,
      cpus: [],
    });
    expect(humanPlayer(long).name).toBe("あいうえおかきくけこさし");
  });

  test("おまかせの職業は同じ種なら同じ", () => {
    const setup = {
      name: "あなた",
      jobId: "office",
      seed: 42,
      cpus: [{ strategy: "steady", jobId: AUTO_JOB }],
    };
    const a = startSession(setup);
    const b = startSession(setup);
    expect(a.setup.cpus[0]?.jobId).toBe(b.setup.cpus[0]?.jobId);
    expect(jobById(a.setup.cpus[0]?.jobId ?? "").name.length).toBeGreaterThan(0);
  });

  test("必要な学歴より下は、職業の条件まで上がる", () => {
    const session = startSession({
      name: "研修",
      jobId: "doctor",
      education: "highSchool",
      seed: 1,
      cpus: [],
    });
    expect(humanPlayer(session).career.education).toBe("university");
    expect(session.setup.education).toBe("university");
  });

  test("段階は計画、出来事か結果、決算のあとに移る", () => {
    let session = startSession({
      name: "段階",
      jobId: "office",
      education: "highSchool",
      seed: 7,
      cpus: [{ strategy: "cashOnly", jobId: "civil" }],
    });
    expect(phaseOf(session)).toBe("plan");
    session = playYear(session);
    expect(phaseOf(session)).toBe("plan");
    for (const player of session.game.players) expect(player.history.length).toBe(1);
  });

  test("CPU2人で、決まった選び方のまま70歳で終わる", () => {
    let session = startSession({
      name: "完走",
      jobId: "office",
      education: "university",
      seed: 12345,
      cpus: [
        { strategy: "steady", jobId: "teacher" },
        { strategy: "highRisk", jobId: "engineer" },
      ],
    });
    let years = 0;
    while (phaseOf(session) !== "finished") {
      session = playYear(session);
      years += 1;
      if (years > 60) throw new Error("終わりません");
    }
    expect(years).toBe(53);
    expect(phaseOf(session)).toBe("finished");
    expect(session.game.finished).toBe(true);
    const you = humanPlayer(session);
    expect(you.history.length).toBe(53);
    expect(you.history[52]?.age).toBe(70);
    expect(session.game.players.map((player) => player.id)).toEqual(["you", "cpu1", "cpu2"]);
  });
});

describe("学費の目安", () => {
  test("大学は卒業までの学費と、足りない分の奨学金", () => {
    const office = estimatedTuition(jobById("office"), "university");
    expect(office.years).toBe(4);
    expect(office.perYear).toBe(man(110));
    expect(office.total).toBe(man(440));
    expect(office.scholarship).toBe(man(10));
  });

  test("高校卒業後すぐ働く進路は学費ゼロ", () => {
    const office = estimatedTuition(jobById("office"), "highSchool");
    expect(office.years).toBe(0);
    expect(office.total).toBe(0);
    expect(office.scholarship).toBe(0);
  });

  test("医師は6年分の学費と奨学金", () => {
    const doctor = estimatedTuition(jobById("doctor"), "university");
    expect(doctor.years).toBe(6);
    expect(doctor.perYear).toBe(man(250));
    expect(doctor.total).toBe(man(1500));
    expect(doctor.scholarship).toBe(man(870));
  });
});
