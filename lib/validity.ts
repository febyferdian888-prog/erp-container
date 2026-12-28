import { tanggal } from "@/lib/format";

type Box = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const isBox = (of: unknown): of is Box => of instanceof HTMLInputElement || of instanceof HTMLSelectElement || of instanceof HTMLTextAreaElement;
const nameOf = (box: Box) => (box.labels?.[0]?.textContent || box.getAttribute("aria-label") || "This field").replace(/[\s\u00a0]*\*$/, "").trim();

function sentence(box: Box) {
  const { validity: wrong } = box;
  const limit = (value: string) => (box.type === "date" ? tanggal(value) : value);
  if (wrong.valueMissing) return `${nameOf(box)} is empty.`;
  if (wrong.badInput) return `${nameOf(box)} is incomplete.`;
  if (wrong.typeMismatch) return `${nameOf(box)} is not a valid email address yet.`;
  if (wrong.rangeUnderflow && "min" in box) return `${nameOf(box)} can be ${limit(box.min)} at the earliest.`;
  if (wrong.rangeOverflow && "max" in box) return `${nameOf(box)} can be ${limit(box.max)} at the latest.`;
  return box.validationMessage;
}

/** Drops earlier explanations, so only what is wrong now counts. */
function forget(form: HTMLFormElement) {
  for (const box of Array.from(form.elements)) if (isBox(box) && box.validity.customError) box.setCustomValidity("");
}

export function complete(form: HTMLFormElement) {
  forget(form);
  return form.reportValidity();
}

/** Browsers explain a wrong field in their own language, which is Indonesian on most office computers. This keeps it in English on every form. */
export function explainFields() {
  const onInvalid = ({ target }: Event) => {
    if (!isBox(target)) return;
    target.setCustomValidity("");
    if (!target.validity.valid) target.setCustomValidity(sentence(target));
  };
  const onInput = ({ target }: Event) => { if (isBox(target)) target.setCustomValidity(""); };
  const onClick = ({ target }: Event) => {
    const form = target instanceof Element ? target.closest("button")?.form : null;
    if (form) forget(form);
  };
  document.addEventListener("invalid", onInvalid, true);
  document.addEventListener("input", onInput, true);
  document.addEventListener("click", onClick, true);
  return () => {
    document.removeEventListener("invalid", onInvalid, true);
    document.removeEventListener("input", onInput, true);
    document.removeEventListener("click", onClick, true);
  };
}
