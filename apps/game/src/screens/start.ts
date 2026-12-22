import {
  type Education,
  estimatedTuition,
  findJob,
  formatYen,
  JOB_CATEGORY_LABEL,
  JOB_KIND_LABEL,
  JOB_LIST,
  JOB_RISK_LABEL,
  type Job,
  type JobCategory,
  jobById,
  levelOf,
  meetsEducation,
  STRATEGIES,
  studyYearsFor,
} from "@life/engine";
import { h } from "../dom";
import { AUTO_JOB, type CpuSetup, type Session, type Setup } from "../session";

const EDUCATIONS = ["highSchool", "vocational", "university"] as const;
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

function radioValue(form: HTMLFormElement, name: string): string | null {
  const item = form.elements.namedItem(name);
  if (item instanceof RadioNodeList) return item.value === "" ? null : item.value;
  if (item instanceof HTMLInputElement && item.checked) return item.value;
  return null;
}

function schoolLabel(education: Education): string {
  if (education === "highSchool") return "高校卒業後";
  if (education === "vocational") return "専門学校";
  return "大学";
}

function educationText(job: Job, education: Education): string {
  const years = studyYearsFor(job, education);
  if (education === "highSchool") {
    return years === 0 ? "高校卒業後に就職（学ぶ年数 0年）" : `高校卒業後（学ぶ年数 ${years}年）`;
  }
  return `${schoolLabel(education)}（学ぶ年数 ${years}年）`;
}

export const DEFAULT_CPU_STRATEGIES = ["steady", "highRisk", "skilled"] as const;

/** 人数分のCPUの初期値。previous にある分だけ引き継ぎ、足りない分は初期の方針を使う。 */
export function cpuFieldsForCount(count: number, previous: readonly CpuSetup[]): CpuSetup[] {
  const n = Math.max(0, Math.min(3, Math.floor(count)));
  const fields: CpuSetup[] = [];
  for (let index = 0; index < n; index++) {
    const kept = previous[index];
    fields.push({
      strategy: kept?.strategy ?? DEFAULT_CPU_STRATEGIES[index] ?? "steady",
      jobId: kept?.jobId ?? AUTO_JOB,
    });
  }
  return fields;
}

function randomSeed(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] ?? 1;
}

function continueLabel(saved: Session): string {
  const you = saved.game.players.find((player) => player.id === "you");
  if (!you) return "続きから";
  const jobName = findJob(you.career.jobId)?.name ?? "職業";
  return `続きから（${you.name}・${you.age}歳・${jobName}）`;
}

export function renderStart(
  root: HTMLElement,
  saved: Session | null,
  onContinue: (session: Session) => void,
  onStart: (setup: Setup) => void,
): void {
  const form = h("form", { class: "start-form" });
  const nameInput = h("input", {
    type: "text",
    name: "name",
    maxLength: 12,
    autoComplete: "name",
    placeholder: "あなた",
    ariaLabel: "名前",
  });
  const cpuCount = h(
    "select",
    { name: "cpu-count", ariaLabel: "一緒に遊ぶ人数" },
    h("option", { value: "0", selected: true }, "0人（ひとりで遊ぶ）"),
    h("option", { value: "1" }, "1人"),
    h("option", { value: "2" }, "2人"),
    h("option", { value: "3" }, "3人"),
  );
  const cpuBox = h("div", { class: "cpu-fields" });
  const educationBox = h("fieldset", {}, h("legend", {}, "学歴"));
  const tuitionBox = h("div", { class: "tuition" });
  const startButton = h("button", { type: "submit", class: "primary" }, "この進路で始める");
  const filterRow = h("div", { class: "filters", role: "group", ariaLabel: "分野でしぼる" });

  const selectedJob = (): Job => findJob(radioValue(form, "job") ?? "") ?? jobById("office");
  const selectedEducation = (job: Job): Education => {
    const value = radioValue(form, "education");
    if (value === "highSchool" || value === "vocational" || value === "university") {
      return meetsEducation(job, value) ? value : job.education;
    }
    return job.education;
  };

  const updateTuition = (): void => {
    const job = selectedJob();
    if (!job) return;
    const education = selectedEducation(job);
    const estimate = estimatedTuition(job, education);
    startButton.textContent = `「${job.name}」の進路で始める`;
    if (estimate.years <= 0) {
      tuitionBox.replaceChildren(
        h("p", {}, "この進路は、高校を出たらすぐ働き始めます。学費はかかりません。"),
      );
      return;
    }
    const scholarship =
      estimate.scholarship > 0
        ? `親からの支援とアルバイトで足りない分は、奨学金（貸与型）として借ります。借りる額の目安は${formatYen(estimate.scholarship)}です。`
        : "親からの支援とアルバイトで、学費と在学中の生活費はまかなえる見込みです。";
    tuitionBox.replaceChildren(
      h(
        "p",
        {},
        `卒業までの学費の目安は、1年${formatYen(estimate.perYear)}、合計${formatYen(estimate.total)}です。`,
      ),
      h("p", {}, scholarship),
    );
  };

  const renderEducation = (): void => {
    const job = selectedJob();
    if (!job) return;
    const current = selectedEducation(job);
    const options = EDUCATIONS.filter((education) => meetsEducation(job, education));
    educationBox.replaceChildren(
      h("legend", {}, "学歴"),
      ...options.map((education) =>
        h(
          "label",
          { class: "choice" },
          h("input", {
            type: "radio",
            name: "education",
            value: education,
            checked: education === current,
            onChange: updateTuition,
          }),
          educationText(job, education),
        ),
      ),
    );
    updateTuition();
  };

  const applyFilter = (category: JobCategory | "all"): void => {
    const cards = form.querySelectorAll(".job-card");
    for (const card of cards) {
      if (!(card instanceof HTMLElement)) continue;
      card.hidden = category !== "all" && card.dataset["category"] !== category;
    }
    const buttons = filterRow.querySelectorAll("button");
    for (const button of buttons) {
      if (!(button instanceof HTMLButtonElement)) continue;
      button.setAttribute(
        "aria-pressed",
        button.dataset["category"] === category ? "true" : "false",
      );
    }
  };

  filterRow.append(
    h(
      "button",
      {
        class: "filter",
        dataset: { category: "all" },
        ariaPressed: "true",
        onClick: () => applyFilter("all"),
      },
      "すべて",
    ),
  );
  for (const category of CATEGORIES) {
    filterRow.append(
      h(
        "button",
        {
          class: "filter",
          dataset: { category },
          ariaPressed: "false",
          onClick: () => applyFilter(category),
        },
        JOB_CATEGORY_LABEL[category],
      ),
    );
  }

  const jobs = h("div", { class: "jobs" });
  for (const job of JOB_LIST) {
    const first = levelOf(job, 1);
    const last = levelOf(job, 6);
    const years = studyYearsFor(job, job.education);
    const yearText = years === 0 ? "学ぶ年数 0年（すぐに働き始める）" : `学ぶ年数 ${years}年`;
    jobs.append(
      h(
        "label",
        { class: "job-card", dataset: { category: job.category } },
        h("input", {
          type: "radio",
          name: "job",
          value: job.id,
          checked: job.id === "office",
          onChange: renderEducation,
        }),
        h(
          "span",
          { class: "job-body" },
          h("span", { class: "job-name" }, job.name),
          h(
            "span",
            { class: "job-meta" },
            `${JOB_KIND_LABEL[job.kind]}・${JOB_RISK_LABEL[job.risk]}`,
          ),
          h("span", {}, `必要な学歴: ${schoolLabel(job.education)}`),
          h("span", {}, yearText),
          h("span", {}, `レベル1 ${first.title} ${formatYen(first.gross)}`),
          h("span", {}, `レベル6 ${last.title} ${formatYen(last.gross)}`),
          h("span", {}, job.description),
        ),
      ),
    );
  }

  const readExistingCpus = (): CpuSetup[] => {
    const previous: CpuSetup[] = [];
    for (let index = 0; index < 3; index++) {
      const strategy = form.elements.namedItem(`strategy-${index}`);
      const job = form.elements.namedItem(`cpu-job-${index}`);
      if (!(strategy instanceof HTMLSelectElement)) break;
      previous.push({
        strategy: strategy.value,
        jobId: job instanceof HTMLSelectElement ? job.value : AUTO_JOB,
      });
    }
    return previous;
  };

  const readCpus = (): CpuSetup[] => cpuFieldsForCount(Number(cpuCount.value), readExistingCpus());

  const renderCpus = (): void => {
    const fields = cpuFieldsForCount(Number(cpuCount.value), readExistingCpus());
    cpuBox.replaceChildren();
    for (let index = 0; index < fields.length; index++) {
      const field = fields[index];
      if (!field) continue;
      const chosen = field.strategy;
      const strategy = h("select", {
        name: `strategy-${index}`,
        ariaLabel: `${index + 1}人目の方針`,
      });
      for (const item of Object.values(STRATEGIES)) {
        strategy.append(h("option", { value: item.id, selected: chosen === item.id }, item.label));
      }
      const description = h("p", { class: "note" }, STRATEGIES[chosen]?.description ?? "");
      strategy.addEventListener("change", () => {
        description.textContent = STRATEGIES[strategy.value]?.description ?? "";
      });
      const job = h("select", { name: `cpu-job-${index}`, ariaLabel: `${index + 1}人目の職業` });
      job.append(h("option", { value: AUTO_JOB, selected: field.jobId === AUTO_JOB }, "おまかせ"));
      for (const item of JOB_LIST) {
        job.append(h("option", { value: item.id, selected: field.jobId === item.id }, item.name));
      }
      cpuBox.append(
        h(
          "fieldset",
          {},
          h("legend", {}, `${index + 1}人目`),
          h("label", { class: "field" }, h("span", {}, "方針"), strategy),
          description,
          h("label", { class: "field" }, h("span", {}, "職業"), job),
        ),
      );
    }
  };
  cpuCount.addEventListener("change", renderCpus);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const job = selectedJob();
    if (!job) return;
    const education = selectedEducation(job);
    onStart({
      name: nameInput.value,
      jobId: job.id,
      education,
      cpus: readCpus(),
      seed: randomSeed(),
    });
  });

  form.append(
    h("h2", {}, "新しくはじめる"),
    h("label", { class: "field" }, h("span", {}, "名前（空でもよい。12文字まで）"), nameInput),
    h("p", { class: "note" }, "空欄のときは「あなた」になります。"),
    h("label", { class: "field" }, h("span", {}, "一緒に遊ぶ人数"), cpuCount),
    h(
      "p",
      { class: "note" },
      "CPUは年末に、選んだ方針で1年を進めます。おまかせにすると、職業は自動で決まります。",
    ),
    cpuBox,
    h("h2", {}, "職業"),
    h("p", { class: "disclaimer" }, "年収はゲーム用の目安で、実際の平均年収ではありません。"),
    filterRow,
    h("fieldset", {}, h("legend", {}, "職業を選ぶ"), jobs),
    educationBox,
    tuitionBox,
    h(
      "div",
      { class: "start-bar" },
      saved
        ? h("p", { class: "warn" }, "はじめから始めると、この端末に残っている記録は消えます。")
        : null,
      startButton,
    ),
  );
  renderEducation();

  const intro = h(
    "div",
    { class: "intro" },
    h("h1", {}, "お金を学ぶ人生ゲーム"),
    h("p", {}, "18歳から70歳まで、1年を1ターンとして遊びます。"),
  );
  if (saved) {
    form.hidden = true;
    const resume = h("div", { class: "resume" });
    resume.append(
      h("button", { class: "primary", onClick: () => onContinue(saved) }, continueLabel(saved)),
      h(
        "button",
        {
          class: "secondary",
          onClick: () => {
            resume.hidden = true;
            form.hidden = false;
            const heading = form.querySelector("h2");
            if (heading instanceof HTMLElement) {
              heading.tabIndex = -1;
              heading.focus();
            }
          },
        },
        "はじめから",
      ),
    );
    root.append(intro, resume, form);
    return;
  }
  root.append(intro, form);
}
