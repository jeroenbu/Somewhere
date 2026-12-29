import { groupStrings } from "./group-strings.ts";
import { placeStrings } from "./place-strings.ts";
import { uiStrings } from "./ui-strings.ts";
import { archiveStrings } from "./archive-strings.ts";

const locales = { nl: "nl-NL", en: "en-GB", de: "de-DE", fr: "fr-FR" };
type Language = keyof typeof locales;
export const languageKey = "somewhere.language";
function preference(): Language {
  try {
    const saved = new URLSearchParams(location.search).get("lang") ?? localStorage.getItem(languageKey);
    if (saved && Object.hasOwn(locales, saved)) return saved as Language;
  } catch {
    // Local storage may be disabled.
  }
  return "nl";
}

export const language = preference();
export const locale = locales[language];
const column = ["en", "de", "fr"].indexOf(language);
const strings = new Map(Object.entries({ ...uiStrings, ...archiveStrings, ...placeStrings, ...groupStrings }));

export function t(text: string, values: Record<string, string | number> = {}): string {
  const pattern = strings.get(text)?.[column] ?? text;
  return pattern.replace(/\{(\w+)\}/g, (original, name) =>
    Object.hasOwn(values, name) ? String(values[name]) : original);
}

// Translate static templates before inserting any user content or Google controls.
export function translateMarkup(root: HTMLElement) {
  if (language === "nl") return;
  const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const raw = node.nodeValue!;
    const label = raw.trim().replace(/\s+/g, " ");
    if (strings.has(label)) node.nodeValue = raw.replace(raw.trim(), () => t(label));
  }
  for (const attr of ["aria-label", "placeholder", "alt"]) {
    for (const element of root.querySelectorAll("[" + attr + "]"))
      element.setAttribute(attr, t(element.getAttribute(attr)!));
  }
}
