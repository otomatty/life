import { findEvent, findJob, formatYen, levelOf } from "@life/engine";
import { h } from "../dom";
import { humanPlayer, phaseOf, type Session } from "../session";
import { lastYearLines } from "../text";
import { renderHud } from "./hud";

function happinessLine(current: number, previous: number | undefined): string {
  if (previous === undefined) return `幸福度は${current}です。`;
  const diff = current - previous;
  if (diff === 0) return `幸福度は${current}で、前年と変わりません。`;
  if (diff > 0) return `幸福度は${current}で、前年より${diff}上がりました。`;
  return `幸福度は${current}で、前年より${Math.abs(diff)}下がりました。`;
}

export function settlementAnnouncement(session: Session): string {
  const report = humanPlayer(session).history.at(-1);
  if (!report) return "年末の決算です。";
  return `${report.age}歳の決算です。純資産は${formatYen(report.netWorth)}です。`;
}

export function renderSettlement(root: HTMLElement, session: Session, onNext: () => void): void {
  const you = humanPlayer(session);
  const report = you.history.at(-1);
  const done = phaseOf(session) === "finished";
  root.append(h("h1", {}, report ? `${report.age}歳の決算` : "年末の決算"), renderHud(session));
  if (!report) {
    root.append(
      h("p", {}, "決算の記録がありません。"),
      h("button", { class: "primary", onClick: onNext }, done ? "結果を見る" : "次の年へ"),
    );
    return;
  }
  const prev = you.history.length >= 2 ? you.history[you.history.length - 2] : undefined;
  const market = lastYearLines(session.game);
  const returns = h("ul");
  if (market) {
    for (const line of market.returns) returns.append(h("li", {}, line));
  }
  const job = findJob(report.jobId);
  const notes = h("ul");
  for (const note of report.notes) notes.append(h("li", {}, note));
  const netDiff =
    prev === undefined
      ? `純資産は${formatYen(report.netWorth)}です。`
      : `純資産は${formatYen(report.netWorth)}です（前年は${formatYen(prev.netWorth)}、差は${formatYen(report.netWorth - prev.netWorth)}）。`;
  root.append(
    h("p", {}, done ? "これでゲームは終わりです。" : `次は${you.age}歳の計画です。`),
    h("h2", {}, "この年の景気"),
    h(
      "p",
      {},
      market ? `景気は「${market.regime}」でした。` : `景気は「${report.regime}」でした。`,
    ),
  );
  if (market) root.append(returns);
  const money = h("table", { class: "money-table" });
  const moneyBody = h("tbody");
  const moneyRows: [string, string][] = [
    ["収入", formatYen(report.income)],
    ["支出", formatYen(report.expenses)],
    ["返済", formatYen(report.loanPayments)],
    ["積立", formatYen(report.invested)],
    ["値動きの損益", formatYen(report.investmentGain)],
    ["税金と社会保険料", formatYen(report.taxes)],
  ];
  for (const [label, value] of moneyRows) {
    moneyBody.append(h("tr", {}, h("th", {}, label), h("td", { class: "num" }, value)));
  }
  money.append(moneyBody);
  root.append(
    h("h2", {}, "お金の出入り"),
    h("div", { class: "table-wrap" }, money),
    h("p", {}, netDiff),
    h("h2", {}, "暮らしと仕事"),
    h("p", {}, happinessLine(report.happiness, prev?.happiness)),
  );
  if (job) {
    root.append(
      h("p", {}, `${job.name}　レベル${report.jobLevel}　${levelOf(job, report.jobLevel).title}`),
    );
  }
  if (report.notes.length > 0) root.append(notes);

  if (session.setup.cpus.length > 0) {
    const cpuBox = h("section", {}, h("h2", {}, "ほかの人の1年"));
    for (let index = 0; index < session.setup.cpus.length; index++) {
      const id = `cpu${index + 1}`;
      const player = session.game.players.find((item) => item.id === id);
      if (!player) continue;
      const cpuReport = player.history.find((item) => item.yearIndex === report.yearIndex);
      const records = session.game.resolved.filter(
        (item) => item.playerId === id && item.yearIndex === report.yearIndex,
      );
      const block = h("section", { class: "cpu-year" }, h("h3", {}, player.name));
      if (records.length === 0) block.append(h("p", {}, "今年は何事もなかった。"));
      for (const record of records) {
        const event = findEvent(record.eventId);
        const choice = event?.choices.find((item) => item.id === record.choiceId);
        block.append(
          h("p", { class: "cpu-event" }, event?.title ?? "出来事"),
          h("p", {}, choice?.label ?? "選んだ内容は記録されています。"),
          h("p", {}, record.lesson),
        );
      }
      if (cpuReport) block.append(h("p", {}, `純資産 ${formatYen(cpuReport.netWorth)}`));
      cpuBox.append(block);
    }
    root.append(cpuBox);
  }

  root.append(
    h(
      "div",
      { class: "action-bar" },
      h("button", { class: "primary", onClick: onNext }, done ? "結果を見る" : "次の年へ"),
    ),
  );
}
