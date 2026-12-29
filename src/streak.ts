import { countryGuess, insideArea } from "./game/game.ts";
import { loadNetherlands, loadRegions, worldAreas, type WorldArea } from "./game/locations.ts";
import { areaName, remember, worldPicker, worldTitle } from "./game/world.ts";
import { localize, locale, t, translateMarkup } from "./i18n/i18n.ts";
import { hasStreet, prepareStreet, rememberStart, showStreet, StreetError } from "./panorama.ts";
import "./streak.css";

import { recordKey } from "./settings/keys.ts";

export function openStreak(root: HTMLElement) {
  root.className = "streak";
  root.innerHTML = `
    <h1>Landenreeks</h1>
    <p>Raad het land van de startplek. Eén fout beëindigt je reeks. Elke nieuwe plek gebruikt één Street View-ronde.</p>
    <strong role="status"></strong>
    <label class="level"></label>
    <div class="scene"></div>
    <div class="controls"></div>
    <label class="choice" hidden>Land<select id="country"></select></label>
    <p class="feedback" aria-live="polite"></p>
    <button class="action"></button>`;
  translateMarkup(root);
  const find = <T extends HTMLElement = HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const level = find(".level");
  const pick = worldPicker(level);
  const country = find<HTMLSelectElement>("#country");
  const action = find<HTMLButtonElement>(".action");
  const feedback = find(".feedback");
  const options = [...new Set(worldAreas.map(area => area.country))];
  localize(country, () => {
    const current = country.value;
    country.replaceChildren(new Option(t("Geen keuze"), ""));
    for (const id of options.sort((a, b) => areaName(a).localeCompare(areaName(b), locale)))
      country.add(new Option(areaName(id), id));
    country.value = current;
  });
  let run = 0, best = 0;
  try {
    const saved = Number(localStorage.getItem(recordKey));
    if (Number.isSafeInteger(saved) && saved > 0) best = saved;
  } catch { /* Keep the record in memory. */ }
  let phase: "start" | "loading" | "guess" | "correct" | "lost" = "start";
  let target: WorldArea;
  let viewer: ReturnType<typeof showStreet> | undefined;
  let boundaries: Awaited<ReturnType<typeof loadRegions>> | undefined;
  let error = "";
  function render() {
    find("strong").textContent = t("Reeks {run} · Record {best}", { run, best });
    level.hidden = !hasStreet || phase !== "start" && phase !== "lost";
    find(".choice").hidden = phase !== "guess";
    action.hidden = !hasStreet;
    action.disabled = phase === "loading" || (phase === "guess" && !country.value);
    action.textContent = t(phase === "guess" ? "Bevestig mijn gok" : phase === "correct" ? "Volgende ronde"
      : phase === "lost" ? "Nieuwe reeks" : phase === "loading" ? "Laden…" : "Start een potje");
    feedback.textContent = !hasStreet ? t("Voor de landenreeks heb je een Street View-sleutel nodig.")
      : error || (phase === "lost" || phase === "correct"
        ? t(phase === "lost" ? "Reeks voorbij" : "Goed geraden") + " · " + worldTitle(target) : "");
  }
  country.onchange = render;
  action.onclick = async () => {
    if (phase === "loading") return;
    if (phase === "guess") {
      if (!country.value) return;
      const result = countryGuess(run, best, country.value, target.country);
      run = result.length;
      best = result.best;
      try {
        const other = Number(localStorage.getItem(recordKey));
        if (Number.isSafeInteger(other)) best = Math.max(best, other);
        localStorage.setItem(recordKey, String(best));
      } catch { /* Session only. */ }
      phase = result.correct ? "correct" : "lost";
      return render();
    }
    const previous = phase;
    phase = "loading";
    error = "";
    render();
    try {
      boundaries ??= await loadRegions();
      const dutch = await loadNetherlands();
      const start = await prepareStreet(pick, false, Math.random, false, (code, actual) =>
        code === "NL" ? dutch.some(area => insideArea(area, actual))
          : boundaries!.some(area => area.country === code && insideArea(area, actual)));
      viewer?.close();
      viewer = showStreet(find(".scene"), start.pano, () => {}, find(".controls"), reason => {
        viewer?.close();
        viewer = undefined;
        if (phase === "loading") return;
        if (phase === "guess") phase = run ? "correct" : "start";
        error = reason.message;
        render();
      });
      target = start.area!;
      remember(target);
      rememberStart(start.actual);
      country.value = "";
      if (previous === "lost") run = 0;
      phase = "guess";
    } catch (reason) {
      phase = previous;
      error = reason instanceof StreetError ? reason.message : t("De gebieden konden niet laden.");
    }
    render();
  };
  localize(root, render);
}
