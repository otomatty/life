import {
  currentMarket,
  formatYen,
  GameError,
  JOB_CATEGORY_LABEL,
  JOB_KIND_LABEL,
  JOB_RISK_LABEL,
  type Job,
  type JobCategory,
  jobById,
  jobOf,
  levelOf,
} from "@life/engine";
import { h } from "../dom";
import { crossesEmploymentKind, jobChangeList, retirementText } from "../job-change";
import { humanPlayer, type Session } from "../session";
import { renderHud } from "./hud";

const CATEGORIES = [
  "office",
  "service",
  "craft",
  "care",
  "public",
  "professional",
  "creative",
  "business",
  "sports",
] as const satisfies readonly JobCategory[];

function signedYen(value: number): string {
  if (value > 0) return `+${formatYen(value)}`;
  if (value < 0) return `−${formatYen(Math.abs(value))}`;
  return formatYen(0);
}

function kindTable(current: Job, target: Job): HTMLElement {
  const toSelfEmployed = target.kind === "selfEmployed";
  const salaried = {
    pension: "働いている月の分、厚生年金の期間が増える。これまでの期間は残る",
    health: "給料から社会保険料として引かれる",
    severance: "定年のときに受け取れる。転職した時点では払われない",
    tax: "給料として計算する。給与所得控除がある",
  };
  const self = {
    pension: "厚生年金の期間は、これ以上増えない。国民年金の保険料を自分で払う",
    health: "国民健康保険の保険料を自分で払う",
    severance: "退職金はない。転職した時点でも払われない",
    tax: "事業の所得として計算する。青色申告の控除がある",
  };
  const from = toSelfEmployed ? salaried : self;
  const to = toSelfEmployed ? self : salaried;
  const rows: [string, string, string][] = [
    ["年金", from.pension, to.pension],
    ["健康保険", from.health, to.health],
    ["退職金", from.severance, to.severance],
    ["定年", retirementText(current), retirementText(target)],
    ["税", from.tax, to.tax],
  ];
  const table = h("table", { class: "compare-table kind-table" });
  table.append(
    h(
      "thead",
      {},
      h("tr", {}, h("th", {}, "項目"), h("th", {}, "今"), h("th", {}, "転職したあと")),
    ),
  );
  const body = h("tbody");
  for (const [item, before, after] of rows) {
    body.append(h("tr", {}, h("th", {}, item), h("td", {}, before), h("td", {}, after)));
  }
  table.append(body);
  return h(
    "div",
    { class: "table-wrap" },
    h("h2", {}, "働き方が変わるときの違い"),
    h(
      "p",
      { class: "note" },
      "会社員・公務員と、自営業とでは、年金・健康保険・退職金・定年・税の扱いが変わります。",
    ),
    table,
  );
}

export function renderJobChange(
  root: HTMLElement,
  session: Session,
  onBack: () => void,
  onChange: (jobId: string) => void,
): void {
  const you = humanPlayer(session);
  const priceIndex = currentMarket(session.game).priceIndex;
  const current = jobOf(you);
  let category: JobCategory | "all" = "all";
  let selectedId: string | null = null;
  let confirming = false;
  let errorText = "";

  const focusHeading = (): void => {
    const heading = root.querySelector("h1");
    if (heading instanceof HTMLElement) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    window.scrollTo(0, 0);
  };

  const draw = (restore: "heading" | "filter" | "none" = "none"): void => {
    const scrollY = window.scrollY;
    root.replaceChildren();
    root.append(h("h1", {}, "転職"), renderHud(session));
    root.append(
      h(
        "p",
        {},
        `今の職業は「${current.name}」レベル${you.career.level} ${levelOf(current, you.career.level).title}です。`,
      ),
      h("p", { class: "disclaimer" }, "年収はゲーム用の目安で、実際の平均年収ではありません。"),
    );

    if (errorText) root.append(h("p", { class: "warn" }, errorText));

    if (confirming && selectedId) {
      const target = jobById(selectedId);
      const list = jobChangeList(you, priceIndex);
      const option = list.options.find((item) => item.job.id === selectedId);
      root.append(h("h2", {}, "この職業に転職しますか"));
      if (option) {
        root.append(
          h(
            "p",
            {},
            `${target.name}　レベル${option.check.level}　${levelOf(target, option.check.level).title}`,
          ),
          h(
            "p",
            {},
            `転職後の年収の目安 ${formatYen(option.nextGross)}（今との差 ${signedYen(option.diff)}）`,
          ),
          h("p", {}, `学び直し・開業の費用 ${formatYen(option.check.cost)}`),
          h(
            "p",
            {},
            `働き方 ${JOB_KIND_LABEL[target.kind]}　リスク ${JOB_RISK_LABEL[target.risk]}`,
          ),
        );
      }
      if (crossesEmploymentKind(current.kind === "selfEmployed", target.kind === "selfEmployed")) {
        root.append(kindTable(current, target));
      }
      root.append(
        h(
          "div",
          { class: "action-bar action-row" },
          h(
            "button",
            {
              class: "primary",
              onClick: () => {
                try {
                  onChange(selectedId ?? "");
                } catch (error) {
                  errorText = error instanceof GameError ? error.message : "転職できませんでした";
                  confirming = false;
                  draw("heading");
                }
              },
            },
            "転職する",
          ),
          h(
            "button",
            {
              class: "secondary",
              onClick: () => {
                confirming = false;
                draw("heading");
              },
            },
            "一覧に戻る",
          ),
        ),
      );
      if (restore === "heading") focusHeading();
      return;
    }

    root.append(
      h("h2", {}, "転職の決まり"),
      h(
        "ul",
        {},
        h("li", {}, "転職は3年に1回までです。"),
        h("li", {}, "同じ分野なら、レベルは1つ下がるだけです。"),
        h("li", {}, "別の分野なら、レベルはおよそ半分からやり直します。"),
        h("li", {}, "経験値は0に戻ります。"),
      ),
    );

    const list = jobChangeList(you, priceIndex, category);
    if (list.commonReason) {
      root.append(h("p", { class: "warn" }, list.commonReason));
      root.append(
        h(
          "div",
          { class: "action-bar" },
          h("button", { class: "secondary", onClick: onBack }, "計画に戻る"),
        ),
      );
      return;
    }

    const filterRow = h("div", { class: "filters", role: "group", ariaLabel: "分野でしぼる" });
    const apply = (next: JobCategory | "all"): void => {
      category = next;
      draw("filter");
    };
    filterRow.append(
      h(
        "button",
        {
          class: "filter",
          dataset: { category: "all" },
          ariaPressed: category === "all" ? "true" : "false",
          onClick: () => apply("all"),
        },
        "すべて",
      ),
    );
    for (const item of CATEGORIES) {
      filterRow.append(
        h(
          "button",
          {
            class: "filter",
            dataset: { category: item },
            ariaPressed: category === item ? "true" : "false",
            onClick: () => apply(item),
          },
          JOB_CATEGORY_LABEL[item],
        ),
      );
    }
    root.append(h("h2", {}, "職業の一覧"), filterRow);

    const jobs = h("div", { class: "jobs" });
    for (const option of list.options) {
      const job = option.job;
      const title = levelOf(job, option.check.level).title;
      const body = h(
        "span",
        { class: "job-body" },
        h("span", { class: "job-name" }, job.name),
        h(
          "span",
          { class: "job-meta" },
          `${JOB_KIND_LABEL[job.kind]}・${JOB_RISK_LABEL[job.risk]}`,
        ),
        h("span", {}, `転職後 レベル${option.check.level}　${title}`),
        h("span", {}, `年収の目安 ${formatYen(option.nextGross)}`),
        h("span", {}, `今の年収との差 ${signedYen(option.diff)}`),
        h("span", {}, `学び直し・開業の費用 ${formatYen(option.check.cost)}`),
      );
      if (!option.check.ok) {
        body.append(h("span", { class: "warn" }, option.check.reason ?? "転職できません"));
        jobs.append(h("div", { class: "job-card job-blocked" }, body));
        continue;
      }
      jobs.append(
        h(
          "button",
          {
            class: "job-card job-pick",
            onClick: () => {
              selectedId = job.id;
              confirming = true;
              errorText = "";
              draw("heading");
            },
          },
          body,
        ),
      );
    }
    if (list.options.length === 0) {
      root.append(h("p", {}, "この分野に、今選べる職業はありません。"));
    } else {
      root.append(jobs);
    }
    root.append(
      h(
        "div",
        { class: "action-bar" },
        h("button", { class: "secondary", onClick: onBack }, "計画に戻る"),
      ),
    );
    if (restore === "heading") focusHeading();
    if (restore === "filter") {
      window.scrollTo(0, scrollY);
      const pressed = root.querySelector(`.filter[data-category="${category}"]`);
      if (pressed instanceof HTMLElement) pressed.focus({ preventScroll: true });
    }
  };

  draw();
}
