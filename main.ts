import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import { distance, draw, withinRadius, type Point } from "./game.ts";
import { pools, type Place } from "./locations.ts";
import { renderMap, texel } from "./practice.ts";
import { openAtlas, saveVisit } from "./atlas.ts";

const route = location.hash.slice(1);
window.addEventListener("hashchange", () => location.reload());
const key = route === "waar" && import.meta.env.VITE_GOOGLE_MAPS_KEY;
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
let service: google.maps.StreetViewService;
let map: google.maps.Map;
let markers: google.maps.Marker[] = [];
const format = (km: number) =>
  km.toLocaleString("nl-NL", { maximumFractionDigits: 1 }) + " km";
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
    for (const name of Object.keys(pools)) region.add(new Option(name));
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

class QuotaError extends Error {}
async function checkQuota(reserve: boolean) {
  const unavailable = new QuotaError(
    "De dagteller is niet bereikbaar. Street View blijft uit. Probeer het later opnieuw.",
  );
  try {
    const response = await fetch("/api/quota", {
      method: reserve ? "POST" : "GET",
      headers: { "X-Somewhere": "1" },
      cache: "no-store",
    });
    if (response.status === 429)
      throw new QuotaError(
        "De daglimiet is bereikt. Probeer het na middernacht in Californië opnieuw.",
      );
    if (!response.ok) throw unavailable;
    const usage = await response.json();
    if (usage.allowed !== true || !Number.isInteger(usage.remaining))
      throw unavailable;
    el("status").textContent =
      "Vandaag nog " + usage.remaining + " van " + usage.limit + " rondes";
  } catch (error) {
    throw error instanceof QuotaError ? error : unavailable;
  }
}
if (!key) {
  el("settings").hidden = true;
  el("setup").hidden = false;
  play.textContent = "Probeer een oefenronde";
} else {
  setOptions({ key, language: "nl" });
  play.disabled = true;
  checkQuota(false)
    .then(() => {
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
    error instanceof QuotaError
      ? error.message
      : "Street View kon niet laden. Controleer je verbinding, Maps-sleutel en facturering en probeer opnieuw.";
  play.disabled = false;
  round = total = 0;
}
function place(p: Point) {
  if (phase !== "guess") return;
  pin = p;
  guess.disabled = false;
  guess.textContent = "Bevestig mijn gok";
  if (key) {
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
  guess.textContent = "Kies een plek op de kaart";
  el("answer").textContent = "";
  // De eerste ronde is al gereserveerd vóór het laden van de Google-bibliotheken.
  if (key && round > 0) await checkQuota(true);
  el("status").textContent = key
    ? "Ronde " + (round + 1) + " / " + targets.length
    : "Oefenronde";
  if (!key) {
    actual = texel;
    renderDemo();
  } else {
    markers.forEach((m) => m.setMap(null));
    markers = [];
    const { lat, lng } = targets[round];
    const { data } = await service.getPanorama({
      location: { lat, lng },
      radius: 800,
      sources: [google.maps.StreetViewSource.OUTDOOR],
    });
    captured = data.imageDate;
    year.value = "";
    el("time").hidden = !captured;
    actual = data.location!.latLng!.toJSON();
    street.setPano(data.location!.pano);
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
    if (key) {
      Object.assign(window, { gm_authFailure: fail });
      const region = select("region");
      const pool = pools[region];
      targets = draw(pool, Number(select("rounds")));
      const province = region === "Nederland";
      el("area-label").hidden = false;
      el("area-label").querySelector("span")!.textContent = province ? "Provincie" : "Land";
      area.replaceChildren(new Option("Geen keuze", ""));
      const names = new Set(pool.map((p) => province ? p.province! : p.country));
      for (const name of [...names].sort()) area.add(new Option(name));
      await checkQuota(true);
      await Promise.all([
        importLibrary("maps"),
        importLibrary("streetView"),
        importLibrary("marker"),
      ]);
    }
    el("start").hidden = true;
    el("game").hidden = false;
    if (key) {
      service = new google.maps.StreetViewService();
      const movement = select("movement");
      el("street").inert = movement === "still";
      street = new google.maps.StreetViewPanorama(el("street"), {
        clickToGo: movement === "walk",
        linksControl: movement === "walk",
        motionTracking: false,
        motionTrackingControl: false,
        disableDefaultUI: movement === "still",
        imageDateControl: false,
        addressControl: false,
        showRoadLabels: false,
        enableCloseButton: false,
        fullscreenControl: false,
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
    ? "Kenmerkend voor de omgeving, soms buiten beeld: " + target.clue + "."
    : "De rood-witte vuurtoren met zijn donkere lantaarn staat tussen de duinen aan de noordkant van Texel.";
  const observation = note.value.trim();
  el("clue").querySelector("p")!.textContent =
    clue + (observation ? " Jij zag: " + observation : "");
  saveVisit({
    title, actual: target ? { lat: target.lat, lng: target.lng } : texel,
    guess: pin, km, note: observation,
  });
  if (key) {
    markers.push(new google.maps.Marker({ map, position: actual, label: "!" }));
    map.fitBounds(
      new google.maps.LatLngBounds().extend(pin).extend(actual),
      45,
    );
  } else renderDemo();
  el("answer").textContent =
    title + " · " +
    format(km) +
    " ernaast" +
    (round === targets.length && round > 1 ? " · Totaal " + format(total) : "");
  if (target && area.value) {
    const province = select("region") === "Nederland";
    const correct = province ? target.province : target.country;
    const label = province ? "Provincie" : "Land";
    el("answer").append(area.value === correct
      ? " · " + label + " goed! " + correct
      : " · " + label + ": " + correct + " (jij koos " + area.value + ")");
  }
  if (radius()) {
    const result = withinRadius(pin, actual, radius()) ? "Binnen" : "Buiten";
    el("answer").append(" · " + result + " je cirkel van " + format(radius()));
  }
  if (captured)
    el("answer").append(
      " · Opname " +
        captured +
        (year.value ? " (jij koos " + year.value + ")" : ""),
    );
  guess.textContent =
    round >= targets.length ? "Terug naar start" : "Volgende ronde";
};

openPage().catch(() => {
  el("module").textContent = "Dit onderdeel kon niet laden. Ga terug naar het menu en probeer opnieuw.";
});
