import { centreGuessMap, checkQuota, createGuessMap, hasStreet, prepareStreet, StreetError, streetOptions } from "./panorama.ts";
import { startHints } from "./hints.ts";
import { dailyRandom, pickWorld, distance, draw, withinRadius, type Point } from "./game.ts";
import { areaName, remember, worldPicker, worldTitle } from "./world.ts";
import { pools, worldAreas, type Place, type WorldArea } from "./locations.ts";
import { renderMap, texel } from "./practice.ts";
import { openAtlas, saveVisit } from "./atlas.ts";
import { locale, t } from "./i18n.ts";

const route = location.hash.slice(1);
window.addEventListener("hashchange", () => location.reload());
const daily = route === "vandaag";
const useStreet = (daily || route === "waar") && hasStreet;
const el = (id: string) => document.getElementById(id)!;
const play = el("play") as HTMLButtonElement;
const guess = el("guess") as HTMLButtonElement;
const select = (id: string) => (el(id) as HTMLSelectElement).value;
const pick = worldPicker(el("difficulty"));
const area = el("area") as HTMLSelectElement;
const note = el("note") as HTMLInputElement;
const radius = () => Number(select("radius"));
let circle: google.maps.Circle | undefined;
let targets: Place[] = [],
  round = 0,
  total = 0;
let actual: Point, pin: Point | undefined;
let phase: "loading" | "guess" | "answer" = "loading";
let street: google.maps.StreetViewPanorama;
let map: google.maps.Map;
let markers: google.maps.Marker[] = [];
const format = (km: number) =>
  km.toLocaleString(locale, { maximumFractionDigits: 1 }) + " km";
function home() {
  location.hash = "";
}
el("home").onclick = el("back").onclick = home;
async function openPage() {
  const root = el("module");
  el("back").hidden = !route;
  if (daily || route === "waar" || route === "oefenen") {
    if (daily) {
      el("settings").hidden = true;
      el("start").querySelector("h1")!.textContent = t("De plek van vandaag");
      el("start").querySelector("p")!.textContent = hasStreet
        ? t("Elke dag dezelfde startplek voor iedereen. Starten telt als één Street View-ronde.")
        : t("Voor de dagplek heb je een Street View-sleutel nodig. Je kunt wel oefenen met de illustratie.");
    }
    el("start").hidden = false;
    const region = el("region") as HTMLSelectElement;
    for (const name of Object.keys(pools)) region.add(new Option(t(name), name));
    region.onchange = () => { el("difficulty").hidden = region.value !== "Wereld"; };
    if (route === "oefenen") play.click();
    return;
  }
  root.hidden = false;
  switch (route) {
    case "atlas": return openAtlas(root);
    case "groep": return (await import("./group.ts")).openGroup(root);
    default:
      root.hidden = true;
      el("menu").hidden = false;
  }
}

if (!useStreet) {
  el("settings").hidden = true;
  el("setup").hidden = false;
  play.textContent = t("Probeer een oefenronde");
} else {
  play.disabled = true;
  checkQuota(false)
    .then((status) => {
      el("status").textContent = status;
      play.disabled = false;
    })
    .catch(fail);
}
function fail(error?: unknown) {
  el("settings").inert = false;
  el("game").hidden = true;
  el("start").hidden = false;
  el("status").textContent = "";
  el("error").textContent =
    error instanceof StreetError
      ? error.message
      : t("Street View kon niet laden. Controleer je verbinding, Maps-sleutel en facturering en probeer opnieuw.");
  play.disabled = false;
  round = total = 0;
}
function place(p: Point) {
  if (phase !== "guess") return;
  pin = p;
  guess.disabled = false;
  guess.textContent = t("Bevestig mijn gok");
  if (useStreet) {
    circle?.setMap(null);
    if (radius()) {
      circle = new google.maps.Circle({
        map, center: p, radius: radius() * 1000, clickable: false,
        strokeColor: "#124a46", fillColor: "#124a46", strokeWeight: 2,
      });
    }
    markers[0]?.setMap(null);
    markers[0] = new google.maps.Marker({ map, position: p, label: "?" });
  } else renderDemo();
}
function renderDemo() {
  renderMap(el("map"), place, pin, phase === "answer" ? actual : undefined, radius());
}
el("radius").onchange = () => {
  if (pin) place(pin);
};
async function next() {
  phase = "loading";
  pin = undefined;
  circle?.setMap(null);
  area.value = "";
  note.value = "";
  (el("radius") as HTMLSelectElement).value = "0";
  el("extras").hidden = false;
  el("extras").removeAttribute("open");
  el("clue").hidden = true;
  el("clue").removeAttribute("open");
  guess.disabled = true;
  guess.textContent = t("Kies een plek op de kaart");
  el("answer").textContent = "";
  el("hints").hidden = true;
  const random = daily ? dailyRandom() : Math.random;
  const target = daily ? (tried: WorldArea[]) => pickWorld(worldAreas, [], "mixed", tried, random)
    : select("region") === "Wereld" ? pick : targets[round];
  const start = useStreet ? await prepareStreet(target, true, random) : undefined;
  el("start").hidden = true;
  el("game").hidden = false;
  el("status").textContent = useStreet
    ? daily ? t("De plek van vandaag") : t("Ronde {round} / {total}", { round: round + 1, total: targets.length })
    : t("Oefenronde");
  if (!start) {
    actual = texel;
    renderDemo();
  } else {
    Object.assign(window, { gm_authFailure: fail });
    if (round === 0) {
      const movement = select("movement");
      el("street").inert = movement === "still";
      street = new google.maps.StreetViewPanorama(el("street"), {
        clickToGo: movement === "walk",
        linksControl: movement === "walk",
        ...streetOptions,
      });
      map = createGuessMap(el("map"), place);
    }
    markers.forEach((m) => m.setMap(null));
    markers = [];
    actual = start.actual;
    street.setPano(start.pano);
    street.setPov({ heading: 0, pitch: 0 });
    street.setZoom(1);
    street.setVisible(true);
    if (start.area) {
      targets[round] = start.area;
      remember(start.area);
    }
    centreGuessMap(map, select("region"));
  }
  startHints(el("hints"), targets[round], select("region"));
  phase = "guess";
}
play.onclick = async () => {
  play.disabled = true;
  el("settings").inert = true;
  el("error").textContent = "";
  try {
    if (useStreet) {
      const region = select("region");
      const pool = pools[region];
      const count = daily ? 1 : Number(select("rounds"));
      targets = region === "Wereld" ? new Array(count) : draw(pool, count);
      const province = region === "Nederland";
      el("area-label").hidden = false;
      el("area-label").querySelector("span")!.textContent = province ? t("Provincie") : t("Land");
      area.replaceChildren(new Option(t("Geen keuze"), ""));
      const names = new Set(pool.map((p) => province ? p.province! : p.country));
      for (const name of [...names].sort((a, b) => areaName(a).localeCompare(areaName(b), locale)))
        area.add(new Option(areaName(name), name));
    }
    await next();
  } catch (error) {
    fail(error);
  }
};
guess.onclick = () => {
  if (phase === "answer") {
    if (round >= targets.length) home();
    else next().catch(fail);
    return;
  }
  if (!pin) return;
  el("hints").hidden = true;
  phase = "answer";
  round++;
  const km = distance(pin, actual);
  total += km;
  const target = targets[round - 1];
  const title = target && select("region") === "Wereld" ? worldTitle(target as WorldArea)
    : target?.title ?? "Vuurtoren van Texel";
  el("extras").hidden = true;
  el("clue").hidden = false;
  const clue = target
    ? t("Kenmerkend voor de omgeving, soms buiten beeld: {clue}.", { clue: t(target.clue) })
    : t("De rood-witte vuurtoren met zijn donkere lantaarn staat tussen de duinen aan de noordkant van Texel.");
  const observation = note.value.trim();
  el("clue").querySelector("p")!.textContent =
    clue + (observation ? " " + t("Jij zag: {observation}", { observation }) : "");
  saveVisit({
    title, actual: target ? { lat: target.lat, lng: target.lng } : texel,
    guess: pin, km, note: observation,
  });
  if (useStreet) {
    markers.push(new google.maps.Marker({ map, position: actual, label: "!" }));
    map.fitBounds(
      new google.maps.LatLngBounds().extend(pin).extend(actual),
      45,
    );
  } else renderDemo();
  el("answer").textContent =
    t(title) + " · " + t("{distance} ernaast", { distance: format(km) }) +
    (round === targets.length && round > 1 ? " · " + t("Totaal {distance}", { distance: format(total) }) : "");
  if (target && area.value) {
    const province = select("region") === "Nederland";
    const correct = province ? target.province! : target.country;
    const label = province ? t("Provincie") : t("Land");
    el("answer").append(" · " + (area.value === correct
      ? t("{label} goed! {correct}", { label, correct: areaName(correct) })
      : t("{label}: {correct} (jij koos {choice})", { label, correct: areaName(correct), choice: areaName(area.value) })));
  }
  if (radius()) {
    const size = format(radius());
    el("answer").append(" · " + (withinRadius(pin, actual, radius())
      ? t("Binnen je cirkel van {size}", { size })
      : t("Buiten je cirkel van {size}", { size })));
  }
  guess.textContent =
    round >= targets.length ? t("Terug naar start") : t("Volgende ronde");
};

openPage().catch(() => {
  el("module").textContent = t("Dit onderdeel kon niet laden. Ga terug naar het menu en probeer opnieuw.");
});
