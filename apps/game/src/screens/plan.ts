import {
  ASSETS,
  canChooseLane,
  currentMarket,
  estimatePension,
  formatYen,
  INVEST_ASSET_IDS,
  type InvestAssetId,
  isLane,
  LANE_LABEL,
  type Lane,
  LIVING_LABEL,
  type LivingLevel,
  MAN,
  pensionStartRatio,
  rulesOf,
  STUDY_LABEL,
  type StudyLevel,
  stageOf,
  type YearPlan,
  yen,
} from "@life/engine";
import { h } from "../dom";
import { HUMAN_ID, humanPlayer, type Session } from "../session";
import {
  allocationHint,
  allocationPercents,
  countLabel,
  forkSquares,
  lastYearLines,
} from "../text";

const LIVINGS = ["frugal", "standard", "comfortable"] as const;
const STUDIES = ["none", "light", "serious"] as const;
const STEP_MAN = 0.5;
const MAX_MAN = 1000;

function radioValue(form: HTMLFormElement, name: string): string | null {
  const item = form.elements.namedItem(name);
  if (item instanceof RadioNodeList) return item.value === "" ? null : item.value;
  if (item instanceof HTMLInputElement && item.checked) return item.value;
  return null;
}

function livingOf(value: string | null, fallback: LivingLevel): LivingLevel {
  if (value === "frugal" || value === "standard" || value === "comfortable") return value;
  return fallback;
}

function studyOf(value: string | null, fallback: StudyLevel): StudyLevel {
  if (value === "none" || value === "light" || value === "serious") return value;
  return fallback;
}

function readMan(input: HTMLInputElement): number {
  const value = Number(input.value);
  if (!Number.isFinite(value) || value <= 0) return 0;
  const steps = Math.min(MAX_MAN, Math.round(value * 2) / 2);
  return yen(steps * MAN);
}

function sliderStart(allocation: Record<InvestAssetId, number>, id: InvestAssetId): number {
  let sum = 0;
  for (const key of INVEST_ASSET_IDS) sum += Math.max(0, allocation[key]);
  if (sum <= 0) return 0;
  return Math.round((Math.max(0, allocation[id]) / sum) * 100);
}

function readAllocation(form: HTMLFormElement): Record<InvestAssetId, number> {
  const allocation: Record<InvestAssetId, number> = {
    bond: 0,
    worldIndex: 0,
    domesticIndex: 0,
    growthStock: 0,
  };
  for (const id of INVEST_ASSET_IDS) {
    const item = form.elements.namedItem(`alloc-${id}`);
    const raw = item instanceof HTMLInputElement ? Number(item.value) : 0;
    allocation[id] = Number.isFinite(raw) && raw > 0 ? raw : 0;
  }
  return allocation;
}

function moneyField(name: string, label: string, yenAmount: number, note: string): HTMLElement {
  const initial = yenAmount / MAN;
  const shown = h("span", { class: "money-now" }, formatYen(yenAmount));
  const input = h("input", {
    type: "number",
    name,
    min: "0",
    max: String(MAX_MAN),
    step: String(STEP_MAN),
    inputMode: "decimal",
    value: String(initial),
    ariaLabel: label,
  });
  const refresh = (): void => {
    shown.textContent = formatYen(readMan(input));
  };
  input.addEventListener("input", refresh);
  const nudge = (delta: number): void => {
    const next = Math.min(MAX_MAN, Math.max(0, (Number(input.value) || 0) + delta));
    input.value = String(Math.round(next * 2) / 2);
    refresh();
  };
  return h(
    "fieldset",
    { class: "money-field" },
    h("legend", {}, label),
    h("p", { class: "note" }, note),
    h(
      "div",
      { class: "stepper" },
      h("button", { ariaLabel: `${label}を0.5万円減らす`, onClick: () => nudge(-STEP_MAN) }, "−"),
      input,
      h("button", { ariaLabel: `${label}を0.5万円増やす`, onClick: () => nudge(STEP_MAN) }, "＋"),
    ),
    h("p", {}, shown),
  );
}

export function readPlanForm(
  form: HTMLFormElement,
  fallback: YearPlan,
): { plan: Partial<YearPlan>; lane: Lane | undefined } {
  const living = livingOf(radioValue(form, "living"), fallback.living);
  const study = studyOf(radioValue(form, "study"), fallback.study);
  const invest = form.elements.namedItem("invest");
  const deposit = form.elements.namedItem("deposit");
  const nisa = form.elements.namedItem("nisa");
  const pensionStart = form.elements.namedItem("pensionStartAge");
  const laneValue = radioValue(form, "lane");
  const lane = laneValue && isLane(laneValue) ? laneValue : undefined;
  return {
    plan: {
      living,
      study,
      monthlyInvest: invest instanceof HTMLInputElement ? readMan(invest) : 0,
      monthlyDeposit: deposit instanceof HTMLInputElement ? readMan(deposit) : 0,
      allocation: readAllocation(form),
      useNisa: nisa instanceof HTMLInputElement && nisa.checked,
      ...(pensionStart instanceof HTMLSelectElement && {
        pensionStartAge: Number(pensionStart.value),
      }),
    },
    lane,
  };
}

function pensionField(session: Session): HTMLElement | null {
  const you = humanPlayer(session);
  const rules = rulesOf(session.game);
  const { startAge, earliestStartAge, latestStartAge } = rules.pension;
  const startedAt = you.career.pensionStartedAt;
  const percent = (value: number): string =>
    value.toLocaleString("ja-JP", { maximumFractionDigits: 1 });
  if (startedAt !== null) {
    const rate = percent(pensionStartRatio(startedAt, rules) * 100);
    return h("p", {}, `${startedAt}歳から受け取り中（${startAge}歳からの場合の${rate}%）`);
  }
  if (you.age < earliestStartAge || you.age > latestStartAge) return null;

  const selectedAge = Math.max(you.age, you.plan.pensionStartAge);
  const select = h("select", { name: "pensionStartAge", ariaLabel: "受け取りを始める年齢" });
  for (let age = you.age; age <= latestStartAge; age++) {
    const change = percent(Math.abs(pensionStartRatio(age, rules) - 1) * 100);
    const detail = age === startAge ? "基準" : `${change}%${age < startAge ? "減る" : "増える"}`;
    select.append(
      h(
        "option",
        { value: String(age), selected: age === selectedAge },
        `${age}歳から（${detail}）`,
      ),
    );
  }

  const priceIndex = currentMarket(session.game).priceIndex;
  const annual = h("p", { ariaLive: "polite" });
  const refresh = (): void => {
    const amount = estimatePension(you, rules, Number(select.value), priceIndex);
    annual.textContent = `これまでの記録だと、1年に約${formatYen(amount)}（今の物価での手取りの目安）`;
  };
  select.addEventListener("change", refresh);
  refresh();
  return h(
    "fieldset",
    {},
    h("legend", {}, "年金の受け取り"),
    h("label", {}, "受け取りを始める年齢 ", select),
    annual,
    h("p", { class: "note" }, "一度受け取り始めると、取り消せません。増減した割合は一生続きます。"),
    h(
      "p",
      { class: "note" },
      "このゲームは70歳で終わるので、遅らせた分の増加は結果の画面の『1年にもらえる年金』で確かめられます。",
    ),
  );
}

export function renderPlan(
  panel: HTMLElement,
  session: Session,
  chosenLane: Lane | undefined,
  onRoll: (plan: Partial<YearPlan>, lane: Lane | undefined) => void,
  onOpenJob: (plan: Partial<YearPlan>, lane: Lane | undefined) => void,
  onOpenTrade: (plan: Partial<YearPlan>, lane: Lane | undefined) => void,
): void {
  const you = humanPlayer(session);
  const plan = you.plan;
  const position = session.game.positions[HUMAN_ID];
  const form = h("form");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const next = readPlanForm(form, plan);
    onRoll(next.plan, next.lane);
  });

  const news = lastYearLines(session.game);
  if (news) {
    const list = h("ul");
    for (const line of news.returns) list.append(h("li", {}, line));
    form.append(
      h("h2", {}, "去年のニュース"),
      h("p", {}, `去年の景気は「${news.regime}」でした。`),
      list,
    );
  }

  const report = you.history[you.history.length - 1];
  if (report && report.yearIndex === session.game.yearIndex - 1) {
    const left = report.income - report.expenses - report.loanPayments;
    form.append(
      h("h2", {}, "去年の家計"),
      h(
        "p",
        {},
        `収入は${formatYen(report.income)}、支出は${formatYen(report.expenses)}、返済は${formatYen(report.loanPayments)}です。`,
      ),
      h(
        "p",
        {},
        left < 0
          ? "去年は赤字でした。積立や暮らしの大きさを見直す手がかりになります。"
          : `差し引きは${formatYen(left)}です。毎月の積立は、この残りから考えると無理が少ないです。`,
      ),
    );
  }

  const livingBox = h("fieldset", {}, h("legend", {}, "生活水準"));
  for (const living of LIVINGS) {
    livingBox.append(
      h(
        "label",
        { class: "choice" },
        h("input", {
          type: "radio",
          name: "living",
          value: living,
          checked: plan.living === living,
        }),
        LIVING_LABEL[living],
      ),
    );
  }

  const studyBox = h(
    "fieldset",
    {},
    h("legend", {}, "学びへの投資"),
    you.career.status === "employed"
      ? h("p", { class: "note" }, "働いている年は、学ぶほど経験値が早くたまります。")
      : h("p", { class: "note" }, "学びへの投資は、働いている年だけ経験値になります。"),
  );
  for (const study of STUDIES) {
    studyBox.append(
      h(
        "label",
        { class: "choice" },
        h("input", {
          type: "radio",
          name: "study",
          value: study,
          checked: plan.study === study,
        }),
        STUDY_LABEL[study],
      ),
    );
  }

  form.append(
    h("h2", {}, "今年の使い方"),
    h(
      "div",
      { class: "plan-links" },
      h(
        "button",
        {
          class: "secondary",
          onClick: () => {
            const next = readPlanForm(form, plan);
            onOpenJob(next.plan, next.lane);
          },
        },
        "転職を考える",
      ),
      h(
        "button",
        {
          class: "secondary",
          onClick: () => {
            const next = readPlanForm(form, plan);
            onOpenTrade(next.plan, next.lane);
          },
        },
        "売買する",
      ),
    ),
    livingBox,
    studyBox,
    moneyField(
      "invest",
      "毎月の積立",
      plan.monthlyInvest,
      "0.5万円刻みです。給料日に、先にこの額を投資へ回します。",
    ),
    moneyField(
      "deposit",
      "毎月の定期預金",
      plan.monthlyDeposit,
      `架空の市場の商品です。${ASSETS.deposit.description}`,
    ),
  );

  const alloc = h(
    "fieldset",
    {},
    h("legend", {}, "積立の配分"),
    h(
      "p",
      { class: "note" },
      "商品は架空の市場のものです。将来の値動きを約束するものではありません。数字は比率です。",
    ),
  );
  const percentNodes = new Map<InvestAssetId, HTMLElement>();
  for (const id of INVEST_ASSET_IDS) {
    const asset = ASSETS[id];
    const pct = h("span", {});
    percentNodes.set(id, pct);
    alloc.append(
      h(
        "label",
        { class: "alloc" },
        h("span", { class: "alloc-name" }, asset.name, " ", pct),
        h("input", {
          type: "range",
          name: `alloc-${id}`,
          min: "0",
          max: "100",
          step: "1",
          value: String(sliderStart(plan.allocation, id)),
          ariaLabel: asset.name,
        }),
        h("span", { class: "note" }, asset.description),
      ),
    );
  }
  const allocHint = h("p", { class: "note" });
  const refreshPercents = (): void => {
    const allocation = readAllocation(form);
    const percents = allocationPercents(allocation);
    for (const id of INVEST_ASSET_IDS) {
      const node = percentNodes.get(id);
      if (node) node.textContent = `${percents[id]}%`;
    }
    allocHint.textContent = allocationHint(allocation);
  };
  form.addEventListener("input", refreshPercents);
  alloc.append(allocHint);
  form.append(
    alloc,
    h(
      "label",
      { class: "choice" },
      h("input", { type: "checkbox", name: "nisa", value: "yes", checked: plan.useNisa }),
      "NISAを使う（枠の中なら、利益に税金がかかりません）",
    ),
  );

  const pension = pensionField(session);
  if (pension) form.append(pension);

  if (position && canChooseLane(position)) {
    const stage = stageOf(you.age);
    const lanes = h(
      "fieldset",
      {},
      h("legend", {}, "分かれ道"),
      h("p", {}, "この先で道が分かれます。次のサイコロで、どちらかに入れます。"),
    );
    for (const lane of ["steady", "challenge"] as const) {
      lanes.append(
        h(
          "label",
          { class: "choice" },
          h("input", {
            type: "radio",
            name: "lane",
            value: lane,
            checked: (chosenLane ?? position.lane) === lane,
          }),
          `${LANE_LABEL[lane]}（${countLabel(forkSquares(stage, lane))}）`,
        ),
      );
    }
    form.append(lanes);
  }

  form.append(
    h(
      "div",
      { class: "action-bar" },
      h("button", { type: "submit", class: "primary" }, "サイコロを振る"),
    ),
  );
  refreshPercents();
  panel.append(form);
}
