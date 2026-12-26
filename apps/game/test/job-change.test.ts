import { describe, expect, test } from "bun:test";
import { applyAction, availableChoices, currentMarket, JOB_LIST, jobById } from "@life/engine";
import { estimateGrossAfterChange, jobChangeList, retirementText } from "../src/job-change";
import { act, finishYear, HUMAN_ID, type Session, startSession } from "../src/session";

function playYear(session: Session): Session {
  let next = act(session, {
    type: "setPlan",
    playerId: HUMAN_ID,
    plan: { living: "frugal", study: "none", monthlyInvest: 0, monthlyDeposit: 0, useNisa: false },
  });
  next = act(next, { type: "roll", playerId: HUMAN_ID, lane: "steady" });
  if (next.game.pending[HUMAN_ID]) {
    const choice = availableChoices(next.game, HUMAN_ID)[0];
    if (!choice) throw new Error("選択肢がありません");
    next = act(next, { type: "choose", playerId: HUMAN_ID, choiceId: choice.id });
  }
  return finishYear(next);
}

describe("転職の一覧", () => {
  test("在学中は共通の理由だけを返す", () => {
    const session = startSession({
      name: "学生",
      jobId: "doctor",
      education: "university",
      seed: 1,
      cpus: [],
    });
    const you = session.game.players[0];
    if (!you) throw new Error("プレイヤーがいません");
    const list = jobChangeList(you, currentMarket(session.game).priceIndex);
    expect(list.commonReason).toBe("働いている間だけ転職できます");
  });

  test("できる職業が先で、見積もりの年収は実際の転職後と一致する", () => {
    let session = startSession({
      name: "転職",
      jobId: "office",
      education: "highSchool",
      seed: 3,
      cpus: [],
    });
    for (let i = 0; i < 4; i++) session = playYear(session);
    const you = session.game.players[0];
    if (!you) throw new Error("プレイヤーがいません");
    const priceIndex = currentMarket(session.game).priceIndex;
    const list = jobChangeList(you, priceIndex);
    expect(list.commonReason).toBeNull();
    const firstBlocked = list.options.findIndex((item) => !item.check.ok);
    if (firstBlocked >= 0) {
      expect(list.options.slice(0, firstBlocked).every((item) => item.check.ok)).toBe(true);
      expect(list.options.slice(firstBlocked).every((item) => !item.check.ok)).toBe(true);
    }
    const sales = list.options.find((item) => item.job.id === "sales");
    if (!sales?.check.ok) throw new Error("営業に転職できるはずです");
    expect(sales.nextGross).toBe(estimateGrossAfterChange(you, "sales", sales.check.level));
    const after = applyAction(session.game, {
      type: "changeJob",
      playerId: HUMAN_ID,
      jobId: "sales",
    });
    expect(after.players[0]?.career.gross).toBe(sales.nextGross);
    expect(list.options.some((item) => item.job.id === "office")).toBe(false);
    expect(list.options.length).toBe(JOB_LIST.length - 1);
  });
});

describe("定年の説明", () => {
  test("引退のある職業は、引退の年齢と次の職業を出す", () => {
    expect(retirementText(jobById("athlete"))).toBe(
      `34歳で引退し、${jobById("instructor").name}に変わる`,
    );
  });

  test("それ以外は働き方で決まる", () => {
    expect(retirementText(jobById("office"))).toBe("65歳で定年になる");
    const self = JOB_LIST.find((job) => job.kind === "selfEmployed" && !job.exit);
    if (!self) throw new Error("自営業の職業がありません");
    expect(retirementText(self)).toBe("定年はない。ゲームの終わりまで働ける");
  });
});
