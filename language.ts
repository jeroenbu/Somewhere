import { languageKey, language, locale, translateMarkup } from "./i18n.ts";

document.documentElement.lang = language;
const picker = document.querySelector<HTMLSelectElement>("#language")!;
picker.value = language;
picker.hidden = Boolean(location.hash);
picker.onchange = () => {
  const url = new URL(location.href);
  try {
    localStorage.setItem(languageKey, picker.value);
    url.searchParams.delete("lang");
  } catch {
    url.searchParams.set("lang", picker.value);
  }
  history.replaceState(null, "", url);
  location.reload();
};
translateMarkup(document.body);
for (const option of document.querySelectorAll<HTMLOptionElement>("#radius option")) {
  if (Number(option.value)) option.textContent = Number(option.value).toLocaleString(locale) + " km";
}
