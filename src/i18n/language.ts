import { languageKey, language, locale, setLanguage, translatedText, translateMarkup } from "./i18n.ts";

document.documentElement.lang = language;
const picker = document.querySelector<HTMLSelectElement>("#language")!;
picker.value = language;
picker.hidden = location.hash === "#atlas";
picker.onchange = () => {
  const url = new URL(location.href);
  try {
    localStorage.setItem(languageKey, picker.value);
    url.searchParams.delete("lang");
  } catch {
    url.searchParams.set("lang", picker.value);
  }
  history.replaceState(null, "", url);
  setLanguage(picker.value);
};
translateMarkup(document.body);
for (const option of document.querySelectorAll<HTMLOptionElement>("#radius option")) {
  if (Number(option.value)) translatedText(option, () => Number(option.value).toLocaleString(locale) + " km");
}
