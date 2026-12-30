import { groupStrings } from "./group-strings.ts";
import { placeStrings } from "./place-strings.ts";
import { uiStrings } from "./ui-strings.ts";
import { archiveStrings } from "./archive-strings.ts";
import { listStrings } from "./list-strings.ts";
import { streetStrings } from "./street-strings.ts";

const locales = { nl: "nl-NL", en: "en-GB", de: "de-DE", fr: "fr-FR" };
type Language = keyof typeof locales;
export const languageKey = "somewhere.language";
export function preferredLanguage(): Language {
  try {
    const saved = new URLSearchParams(location.search).get("lang") ?? localStorage.getItem(languageKey);
    if (saved && Object.hasOwn(locales, saved)) return saved as Language;
  } catch {
    // Local storage may be disabled.
  }
  return "nl";
}

export let language = preferredLanguage();
export let locale = locales[language];

export const dictionaries = [uiStrings, archiveStrings, placeStrings, groupStrings, listStrings, streetStrings];
const strings = new Map(dictionaries.flatMap(dictionary => Object.entries(dictionary)));

export function t(text: string, values: Record<string, string | number> = {}): string {
  const pattern = strings.get(text)?.[["en", "de", "fr"].indexOf(language)] ?? text;
  return pattern.replace(/\{(\w+)\}/g, (original, name) =>
    Object.hasOwn(values, name) ? String(values[name]) : original);
}

// Close by, metres say more than a rounded "0 km".
// A counter passes its final distance, so the unit stays the same on the way there.
export function distanceText(km: number, digits = 1, final = km) {
  const metres = Math.round(km * 1000);
  return Math.round(final * 1000) < 1000 ? metres.toLocaleString(locale) + " m"
    : km.toLocaleString(locale, { maximumFractionDigits: digits }) + " km";
}
export const languages = ["nl", "en", "de", "fr"] as const;
// Region names hold the catalogue name followed by one name per language.
export const regionName = (names: string[] | undefined) => names?.[languages.indexOf(language) + 1];
// A term in all four languages, Dutch first.
export const inEveryLanguage = (text: string) => [text, ...strings.get(text) ?? []];

// Keep callbacks attached to their own nodes so discarded rounds can be collected.
const translations = new WeakMap<Node, () => void>();

export function localize(node: Node, render: () => void) {
  translations.set(node, render);
  render();
}

export function translatedText(node: Node, text: () => string) {
  localize(node, () => { node.textContent = text(); });
}

export function setLanguage(value: string) {
  if (!Object.hasOwn(locales, value)) return;
  language = value as Language;
  locale = locales[language];
  document.documentElement.lang = language;
  // Collect before rendering because some callbacks replace their own text nodes.
  const updates: (() => void)[] = [];
  const nodes = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node: Node | null = document.body; node; node = nodes.nextNode()) {
    const update = translations.get(node);
    if (update) updates.push(update);
  }
  for (const update of updates) update();
}

// Only register known template labels, before user content or Google controls arrive.
export function translateMarkup(root: HTMLElement) {
  const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const raw = node.nodeValue!;
    const label = raw.trim().replace(/\s+/g, " ");
    if (strings.has(label)) translatedText(node, () => raw.replace(raw.trim(), () => t(label)));
  }
  for (const element of root.querySelectorAll("[aria-label], [placeholder], [alt]")) {
    const attrs = ["aria-label", "placeholder", "alt"].filter(key => element.hasAttribute(key))
      .map(key => [key, element.getAttribute(key)!]);
    localize(element, () => {
      for (const [key, source] of attrs) element.setAttribute(key, t(source));
    });
  }
}
