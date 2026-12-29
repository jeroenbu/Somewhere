import { languageKey, language, locale, setLanguage, translatedText, translateMarkup } from "./i18n.ts";

document.documentElement.lang = language;
const picker = document.querySelector<HTMLSelectElement>("#language")!;
picker.value = language;
const compact = matchMedia("(max-width: 480px)");
const names = Array.from(picker.options, option => option.text);
function sizeLabels() {
  Array.from(picker.options).forEach((option, i) => {
    option.text = compact.matches ? option.value.toUpperCase() : names[i];
    option.setAttribute("aria-label", names[i]);
  });
}
compact.addEventListener("change", sizeLabels);
sizeLabels();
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
