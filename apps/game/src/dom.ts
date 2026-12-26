/** DOMの要素を作る。文字列は必ずテキストとして入れ、innerHTMLは使わない。 */

type Child = Node | string | number | null | undefined | false | readonly Child[];

export interface Props {
  class?: string;
  id?: string;
  role?: string;
  title?: string;
  tabIndex?: number;
  hidden?: boolean;
  type?: string;
  name?: string;
  value?: string;
  min?: string;
  max?: string;
  step?: string;
  maxLength?: number;
  placeholder?: string;
  inputMode?: string;
  autoComplete?: string;
  checked?: boolean;
  disabled?: boolean;
  required?: boolean;
  readOnly?: boolean;
  selected?: boolean;
  open?: boolean;
  htmlFor?: string;
  ariaLabel?: string;
  ariaHidden?: "true" | "false";
  ariaLive?: "polite" | "assertive" | "off";
  ariaBusy?: "true" | "false";
  ariaPressed?: "true" | "false";
  dataset?: Record<string, string>;
  onClick?: (event: MouseEvent) => void;
  onInput?: (event: Event) => void;
  onChange?: (event: Event) => void;
  onSubmit?: (event: SubmitEvent) => void;
  onKeyDown?: (event: KeyboardEvent) => void;
  onPointerDown?: (event: PointerEvent) => void;
  onPointerMove?: (event: PointerEvent) => void;
}

function appendChild(parent: HTMLElement, child: Child): void {
  if (typeof child === "string" || typeof child === "number") {
    parent.append(document.createTextNode(String(child)));
    return;
  }
  if (child instanceof Node) {
    parent.append(child);
    return;
  }
  if (Array.isArray(child)) {
    for (const item of child) appendChild(parent, item);
  }
}

function canDisable(
  el: HTMLElement,
): el is
  | HTMLInputElement
  | HTMLButtonElement
  | HTMLSelectElement
  | HTMLTextAreaElement
  | HTMLFieldSetElement
  | HTMLOptionElement {
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLButtonElement ||
    el instanceof HTMLSelectElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLFieldSetElement ||
    el instanceof HTMLOptionElement
  );
}

function applyProps(el: HTMLElement, props: Props): void {
  if (props.class !== undefined) el.className = props.class;
  if (props.id !== undefined) el.id = props.id;
  if (props.role !== undefined) el.setAttribute("role", props.role);
  if (props.title !== undefined) el.title = props.title;
  if (props.tabIndex !== undefined) el.tabIndex = props.tabIndex;
  if (props.hidden !== undefined) el.hidden = props.hidden;
  if (props.type !== undefined) el.setAttribute("type", props.type);
  if (props.name !== undefined) el.setAttribute("name", props.name);
  if (props.min !== undefined) el.setAttribute("min", props.min);
  if (props.max !== undefined) el.setAttribute("max", props.max);
  if (props.step !== undefined) el.setAttribute("step", props.step);
  if (props.placeholder !== undefined) el.setAttribute("placeholder", props.placeholder);
  if (props.inputMode !== undefined) el.setAttribute("inputmode", props.inputMode);
  if (props.autoComplete !== undefined) el.setAttribute("autocomplete", props.autoComplete);
  if (props.ariaLabel !== undefined) el.setAttribute("aria-label", props.ariaLabel);
  if (props.ariaHidden !== undefined) el.setAttribute("aria-hidden", props.ariaHidden);
  if (props.ariaLive !== undefined) el.setAttribute("aria-live", props.ariaLive);
  if (props.ariaBusy !== undefined) el.setAttribute("aria-busy", props.ariaBusy);
  if (props.ariaPressed !== undefined) el.setAttribute("aria-pressed", props.ariaPressed);
  if (props.htmlFor !== undefined && el instanceof HTMLLabelElement) el.htmlFor = props.htmlFor;
  if (props.maxLength !== undefined && el instanceof HTMLInputElement)
    el.maxLength = props.maxLength;
  if (props.value !== undefined && "value" in el) el.value = props.value;
  if (props.checked !== undefined && el instanceof HTMLInputElement) el.checked = props.checked;
  if (props.readOnly !== undefined && el instanceof HTMLInputElement) el.readOnly = props.readOnly;
  if (props.required !== undefined && el instanceof HTMLInputElement) el.required = props.required;
  if (props.selected !== undefined && el instanceof HTMLOptionElement) el.selected = props.selected;
  if (props.open !== undefined && el instanceof HTMLDetailsElement) el.open = props.open;
  if (props.disabled !== undefined && canDisable(el)) el.disabled = props.disabled;
  if (props.dataset) {
    for (const [key, value] of Object.entries(props.dataset)) el.dataset[key] = value;
  }
  if (props.onClick) {
    el.addEventListener("click", (event) => {
      if (event instanceof MouseEvent) props.onClick?.(event);
    });
  }
  if (props.onInput) el.addEventListener("input", (event) => props.onInput?.(event));
  if (props.onChange) el.addEventListener("change", (event) => props.onChange?.(event));
  if (props.onSubmit && el instanceof HTMLFormElement) {
    el.addEventListener("submit", (event) => props.onSubmit?.(event));
  }
  if (props.onKeyDown) {
    el.addEventListener("keydown", (event) => {
      if (event instanceof KeyboardEvent) props.onKeyDown?.(event);
    });
  }
  if (props.onPointerDown) {
    el.addEventListener("pointerdown", (event) => {
      if (event instanceof PointerEvent) props.onPointerDown?.(event);
    });
  }
  if (props.onPointerMove) {
    el.addEventListener("pointermove", (event) => {
      if (event instanceof PointerEvent) props.onPointerMove?.(event);
    });
  }
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | null,
  ...children: readonly Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (tag === "button" && props?.type === undefined) el.setAttribute("type", "button");
  if (props) applyProps(el, props);
  for (const child of children) appendChild(el, child);
  return el;
}
