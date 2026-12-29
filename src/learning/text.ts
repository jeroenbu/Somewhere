import { language, locale, t } from "../i18n/i18n.ts";
import { learningStrings } from "./strings.ts";

const slot = ["en", "de", "fr"];

// Learning texts have their own dictionary. Anything missing there falls back to the shared one.
export function lt(text: string, values: Record<string, string | number> = {}): string {
  const own = learningStrings[text];
  if (!own) return t(text, values);
  const pattern = own[slot.indexOf(language)] ?? text;
  return pattern.replace(/\{(\w+)\}/g, (original, name) => Object.hasOwn(values, name) ? String(values[name]) : original);
}

export const number = (value: number, digits = 0) => value.toLocaleString(locale, { maximumFractionDigits: digits });
export const list = (items: string[]) => new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(items);

function displayName(type: "language" | "script", code: string) {
  try { return new Intl.DisplayNames([locale], { type }).of(code) ?? code; } catch { return code; }
}
export const languageName = (code: string) => displayName("language", code);
export const scriptName = (code: string) => displayName("script", code);
