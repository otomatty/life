import { GameError, type Lane, type Trade, type YearPlan } from "@life/engine";
import "./style.css";
import { clearSession, loadSession, saveSession } from "./save";
import type { BoardAnimation } from "./screens/board";
import { cancelFinishedWork, renderFinished } from "./screens/finished";
import { renderJobChange } from "./screens/job";
import { renderPlay } from "./screens/play";
import { resultAnnouncement } from "./screens/result";
import { renderSettlement, settlementAnnouncement } from "./screens/settlement";
import { renderStart } from "./screens/start";
import { renderTrade } from "./screens/trade";
import {
  act,
  finishYear,
  followSession,
  HUMAN_ID,
  phaseOf,
  type Session,
  type Setup,
  startSession,
} from "./session";

type Mode = "start" | "play" | "settlement" | "finished" | "job" | "trade";

const app = document.querySelector("#app");
const live = document.querySelector("#live");
const notice = document.querySelector("#notice");

let session: Session | null = null;
let mode: Mode = "start";
let cashDelta: number | null = null;
let animation: BoardAnimation | null = null;
let saveWarned = false;
/** 転職・売買の画面へ行く前に選んでいた道。セーブには入れない。 */
let chosenLane: Lane | undefined;

const SAVE_WARNING = "この端末には保存できない";

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function showNotice(text: string): void {
  if (!(notice instanceof HTMLElement)) return;
  notice.hidden = false;
  notice.textContent = text;
}

function warnSaveOnce(): void {
  if (saveWarned) return;
  saveWarned = true;
  showNotice(SAVE_WARNING);
}

/** 保存できたので警告を取り下げる。操作エラーなど、別の通知は残す。 */
function clearSaveWarning(): void {
  if (!saveWarned) return;
  saveWarned = false;
  if (!(notice instanceof HTMLElement) || notice.textContent !== SAVE_WARNING) return;
  notice.hidden = true;
  notice.textContent = "";
}

function persist(next: Session): void {
  const store = browserStorage();
  if (!store || !saveSession(store, next)) warnSaveOnce();
  else clearSaveWarning();
}

function announce(text: string): void {
  if (!(live instanceof HTMLElement)) return;
  live.textContent = "";
  window.setTimeout(() => {
    live.textContent = text;
  }, 50);
}

function focusTop(): void {
  if (!(app instanceof HTMLElement)) return;
  const heading = app.querySelector("h1");
  if (heading instanceof HTMLElement) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  window.scrollTo(0, 0);
}

function showError(error: unknown): void {
  showNotice(error instanceof GameError ? error.message : "操作できませんでした");
}

function clearTransientNotice(): void {
  if (!(notice instanceof HTMLElement)) return;
  if (saveWarned) {
    showNotice(SAVE_WARNING);
    return;
  }
  notice.hidden = true;
  notice.textContent = "";
}

function applyPlan(plan: Partial<YearPlan>): boolean {
  if (!session) return false;
  try {
    session = act(session, { type: "setPlan", playerId: HUMAN_ID, plan });
    persist(session);
    return true;
  } catch (error) {
    showError(error);
    return false;
  }
}

function show(): void {
  if (!(app instanceof HTMLElement)) return;
  cancelFinishedWork();
  clearTransientNotice();
  app.replaceChildren();
  const current = session;
  if (mode === "start" || !current) {
    const store = browserStorage();
    if (!store) warnSaveOnce();
    renderStart(
      app,
      store ? loadSession(store) : null,
      (loaded) => {
        session = loaded;
        chosenLane = undefined;
        cashDelta = null;
        animation = null;
        mode = phaseOf(loaded) === "finished" ? "finished" : "play";
        show();
      },
      (setup: Setup) => {
        const store = browserStorage();
        if (store) clearSession(store);
        session = startSession(setup);
        chosenLane = undefined;
        persist(session);
        cashDelta = null;
        animation = null;
        mode = "play";
        show();
      },
    );
  } else if (mode === "job") {
    const live = followSession(session ?? current);
    renderJobChange(
      app,
      live.get(),
      () => {
        mode = "play";
        show();
      },
      (jobId) => {
        session = live.apply({ type: "changeJob", playerId: HUMAN_ID, jobId });
        persist(session);
        mode = "play";
        show();
      },
    );
  } else if (mode === "trade") {
    const live = followSession(session ?? current);
    renderTrade(
      app,
      live.get(),
      () => {
        mode = "play";
        show();
      },
      (trade: Trade) => {
        const next = live.apply({ type: "trade", playerId: HUMAN_ID, trades: [trade] });
        session = next;
        persist(session);
        return next;
      },
    );
  } else if (mode === "settlement") {
    renderSettlement(app, current, () => {
      mode = phaseOf(current) === "finished" ? "finished" : "play";
      show();
    });
    announce(settlementAnnouncement(current));
  } else if (mode === "finished" || phaseOf(current) === "finished") {
    mode = "finished";
    renderFinished(app, current, () => {
      session = null;
      chosenLane = undefined;
      mode = "start";
      show();
    });
  } else {
    renderPlay(app, {
      session: current,
      animating: animation !== null,
      animation,
      cashDelta,
      chosenLane,
      onRoll: (plan, lane) => roll(plan, lane),
      onChoose: (choiceId) => choose(choiceId),
      onSettle: () => settle(),
      onAnimationDone: () => finishAnimation(),
      onOpenJob: (plan, lane) => {
        if (!applyPlan(plan)) return;
        chosenLane = lane;
        mode = "job";
        show();
      },
      onOpenTrade: (plan, lane) => {
        if (!applyPlan(plan)) return;
        chosenLane = lane;
        mode = "trade";
        show();
      },
    });
  }
  focusTop();
}

function roll(plan: Partial<YearPlan>, lane: Lane | undefined): void {
  if (!session || animation) return;
  const from = session.game.positions[HUMAN_ID];
  if (!from) return;
  try {
    let next = act(session, { type: "setPlan", playerId: HUMAN_ID, plan });
    next = act(next, {
      type: "roll",
      playerId: HUMAN_ID,
      ...(lane ? { lane } : {}),
    });
    session = next;
    chosenLane = undefined;
    persist(session);
  } catch (error) {
    showError(error);
    return;
  }
  const steps = session.game.lastRoll[HUMAN_ID];
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduce && steps !== undefined && steps > 0) {
    animation = { pieceId: HUMAN_ID, from, steps, lane: lane ?? from.lane };
    show();
    return;
  }
  animation = null;
  show();
  if (phaseOf(session) === "result") announce(resultAnnouncement(session, null));
}

function finishAnimation(): void {
  animation = null;
  show();
  if (session && phaseOf(session) === "result") announce(resultAnnouncement(session, null));
}

function choose(choiceId: string): void {
  if (!session || animation) return;
  const before = session.game.players.find((player) => player.id === HUMAN_ID)?.cash ?? 0;
  try {
    session = act(session, { type: "choose", playerId: HUMAN_ID, choiceId });
  } catch (error) {
    showError(error);
    return;
  }
  const after = session.game.players.find((player) => player.id === HUMAN_ID)?.cash ?? before;
  cashDelta = after - before;
  persist(session);
  show();
  announce(resultAnnouncement(session, cashDelta));
}

function settle(): void {
  if (!session || animation) return;
  try {
    session = finishYear(session);
  } catch (error) {
    showError(error);
    return;
  }
  cashDelta = null;
  animation = null;
  persist(session);
  mode = "settlement";
  show();
}

if (!browserStorage()) warnSaveOnce();
show();
