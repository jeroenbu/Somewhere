import { checkQuota, hasStreet, prepareStreet, StreetError, streetOptions } from "./panorama.ts";
import { distance, draw, withinRadius, type Point } from "./game.ts";
import { pools, type Place } from "./locations.ts";
import { renderMap, texel } from "./practice.ts";
import { openAtlas, saveVisit } from "./atlas.ts";
import { locale, t } from "./i18n.ts";

const route = location.hash.slice(1);
window.addEventListener("hashchange", () => location.reload());
const useStreet = route === "waar" && hasStreet;
const el = (id: string) => document.getElementById(id)!;
const play = el("play") as HTMLButtonElement;
const guess = el("guess") as HTMLButtonElement;
const select = (id: string) => (el(id) as HTMLSelectElement).value;
const area = el("area") as HTMLSelectElement;
const note = el("note") as HTMLInputElement;
const radius = () => Number(select("radius"));
let circle: google.maps.Circle | undefined;
let targets: Place[] = [],
  round = 0,
  total = 0;
let actual: Point, pin: Point | undefined;
let captured: string | undefined;
const year = el("year") as HTMLInputElement;
year.max = String(new Date().getFullYear());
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
  if (route === "waar" || route === "oefenen") {
    el("start").hidden = false;
    const region = el("region") as HTMLSelectElement;
    for (const name of Object.keys(pools)) region.add(new Option(t(name), name));
    if (route === "oefenen") play.click();
    return;
  }
  root.hidden = false;
  switch (route) {
    case "atlas": return openAtlas(root);
    case "groep": return (await import("./group.ts")).openGroup(root);
    case "tijd":
    case "combinatie": return (await import("./time.ts")).openTime(root, route === "combinatie");
    case "vandaag": return (await import("./time.ts")).openDaily(root);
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
  const start = useStreet ? await prepareStreet(targets[round], true) : undefined;
  el("start").hidden = true;
  el("game").hidden = false;
  el("status").textContent = useStreet
    ? t("Ronde {round} / {total}", { round: round + 1, total: targets.length })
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
      map = new google.maps.Map(el("map"), {
        disableDefaultUI: true,
        zoomControl: true,
        gestureHandling: "greedy",
        clickableIcons: false,
      });
      map.addListener("click", (e: google.maps.MapMouseEvent) => {
        if (e.latLng) place(e.latLng.toJSON());
      });
    }
    markers.forEach((m) => m.setMap(null));
    markers = [];
    captured = start.captured;
    year.value = "";
    el("time").hidden = !captured;
    actual = start.actual;
    street.setPano(start.pano);
    street.setPov({ heading: 0, pitch: 0 });
    street.setZoom(1);
    street.setVisible(true);
    const region = select("region");
    map.setCenter(
      region === "Nederland"
        ? { lat: 52.2, lng: 5.4 }
        : region === "Europa"
          ? { lat: 50, lng: 10 }
          : { lat: 20, lng: 0 },
    );
    map.setZoom(region === "Nederland" ? 6 : region === "Europa" ? 3 : 1);
  }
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
      targets = draw(pool, Number(select("rounds")));
      const province = region === "Nederland";
      el("area-label").hidden = false;
      el("area-label").querySelector("span")!.textContent = province ? t("Provincie") : t("Land");
      area.replaceChildren(new Option(t("Geen keuze"), ""));
      const names = new Set(pool.map((p) => province ? p.province! : p.country));
      for (const name of [...names].sort((a, b) => t(a).localeCompare(t(b), locale)))
        area.add(new Option(t(name), name));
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
  if (!pin || !year.reportValidity()) return;
  el("time").hidden = true;
  phase = "answer";
  round++;
  const km = distance(pin, actual);
  total += km;
  const target = targets[round - 1];
  const title = target?.title ?? "Vuurtoren van Texel";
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
      ? t("{label} goed! {correct}", { label, correct: t(correct) })
      : t("{label}: {correct} (jij koos {choice})", { label, correct: t(correct), choice: t(area.value) })));
  }
  if (radius()) {
    const size = format(radius());
    el("answer").append(" · " + (withinRadius(pin, actual, radius())
      ? t("Binnen je cirkel van {size}", { size })
      : t("Buiten je cirkel van {size}", { size })));
  }
  if (captured)
    el("answer").append(
      " · " + (year.value
        ? t("Opname {date} (jij koos {year})", { date: captured, year: year.value })
        : t("Opname {date}", { date: captured })),
    );
  guess.textContent =
    round >= targets.length ? t("Terug naar start") : t("Volgende ronde");
};

openPage().catch(() => {
  el("module").textContent = t("Dit onderdeel kon niet laden. Ga terug naar het menu en probeer opnieuw.");
});
