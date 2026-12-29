import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import { geoEquirectangular, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import atlas from "world-atlas/countries-110m.json";
import { distance, draw, type Point } from "./game.ts";

const key = import.meta.env.VITE_GOOGLE_MAPS_KEY;
const el = (id: string) => document.getElementById(id)!;
const play = el("play") as HTMLButtonElement;
const guess = el("guess") as HTMLButtonElement;
const select = (id: string) => (el(id) as HTMLSelectElement).value;
const nl = [
  [52.373, 4.895],
  [51.921, 4.48],
  [52.09, 5.12],
  [53.218, 6.566],
  [51.847, 5.864],
  [50.85, 5.69],
  [52.512, 6.09],
  [51.44, 5.48],
];
const eu = [
  [48.856, 2.351],
  [41.89, 12.49],
  [38.71, -9.14],
  [59.33, 18.066],
  [52.52, 13.405],
  [51.506, -0.127],
  [50.087, 14.42],
  [40.416, -3.703],
];
const world = [
  [40.75, -73.985],
  [-33.87, 151.206],
  [35.68, 139.76],
  [-34.61, -58.38],
  [-33.928, 18.42],
  [43.65, -79.38],
  [1.29, 103.85],
  [19.433, -99.133],
  [-23.55, -46.63],
  [37.78, -122.41],
];
const pools: Record<string, number[][]> = {
  Wereld: [...world, ...eu, nl[0]],
  Europa: [...eu, nl[0]],
  Nederland: nl,
};
let targets: number[][] = [],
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
el("home").onclick = () => location.reload();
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
    markers[0]?.setMap(null);
    markers[0] = new google.maps.Marker({ map, position: p, label: "?" });
  } else renderDemo();
}
const projection = geoEquirectangular()
  .scale(360 / Math.PI)
  .translate([360, 180]);
const data = atlas as unknown as Topology<{ countries: GeometryCollection }>;
const outline = geoPath(projection)(feature(data, data.objects.countries));
function renderDemo() {
  const dot = (p: Point, color: string) => {
    const [x, y] = projection([p.lng, p.lat])!;
    return (
      '<circle cx="' +
      x +
      '" cy="' +
      y +
      '" r="7" stroke="white" stroke-width="2" fill="' +
      color +
      '"/>'
    );
  };
  el("map").innerHTML =
    '<svg class="atlas" viewBox="0 0 720 360"><path fill="#fff5da" stroke="#90a99e" stroke-width=".6" d="' +
    outline +
    '"/>' +
    (pin ? dot(pin, "#124a46") : "") +
    (phase === "answer" ? dot(actual, "#d5512f") : "") +
    "</svg>";
  const svg = document.querySelector<SVGSVGElement>("svg.atlas")!;
  svg.onclick = (e) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.getScreenCTM()!.inverse(),
    );
    if (p.x < 0 || p.x > 720 || p.y < 0 || p.y > 360) return;
    const [lng, lat] = projection.invert!([p.x, p.y])!;
    place({ lat, lng });
  };
}
async function next() {
  phase = "loading";
  pin = undefined;
  guess.disabled = true;
  guess.textContent = "Kies een plek op de kaart";
  el("answer").textContent = "";
  // De eerste ronde is al gereserveerd vóór het laden van de Google-bibliotheken.
  if (key && round > 0) await checkQuota(true);
  el("status").textContent = key
    ? "Ronde " + (round + 1) + " / " + targets.length
    : "Oefenronde";
  if (!key) {
    actual = { lat: 53.182, lng: 4.855 };
    renderDemo();
  } else {
    markers.forEach((m) => m.setMap(null));
    markers = [];
    const [lat, lng] = targets[round];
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
  el("error").textContent = "";
  try {
    if (key) {
      Object.assign(window, { gm_authFailure: fail });
      targets = draw(pools[select("region")], Number(select("rounds")));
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
      street = new google.maps.StreetViewPanorama(el("street"), {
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
    if (round >= targets.length) location.reload();
    else next().catch(fail);
    return;
  }
  if (!pin || !year.reportValidity()) return;
  el("time").hidden = true;
  phase = "answer";
  round++;
  const km = distance(pin, actual);
  total += km;
  if (key) {
    markers.push(new google.maps.Marker({ map, position: actual, label: "!" }));
    map.fitBounds(
      new google.maps.LatLngBounds().extend(pin).extend(actual),
      45,
    );
  } else renderDemo();
  el("answer").textContent =
    (key ? "" : "Vuurtoren van Texel · ") +
    format(km) +
    " ernaast" +
    (round === targets.length && round > 1 ? " · Totaal " + format(total) : "");
  if (captured)
    el("answer").append(
      " · Opname " +
        captured +
        (year.value ? " (jij koos " + year.value + ")" : ""),
    );
  guess.textContent =
    round >= targets.length ? "Terug naar start" : "Volgende ronde";
};
