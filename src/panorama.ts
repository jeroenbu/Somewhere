import { startsKey } from "./settings/keys.ts";
import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import { countryRoads, type ListArea, type Place, type WorldArea } from "./game/locations.ts";
import { worldRoadPoint, freshStart, historyLimit, separationMetres, listPoint, insideArea, distance, searchPoint, type Point } from "./game/game.ts";
import { locale, t, translatedText } from "./i18n/i18n.ts";

const key = import.meta.env.VITE_GOOGLE_MAPS_KEY?.trim();
export const hasStreet = Boolean(key);
export class StreetError extends Error {}

export async function checkQuota(reserve: boolean) {
  const unavailable = new StreetError(
    t("De dagteller is niet bereikbaar. Street View blijft uit. Probeer het later opnieuw."),
  );
  try {
    const response = await fetch("/api/quota", {
      method: reserve ? "POST" : "GET",
      headers: { "X-Somewhere": "1" },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 429)
      throw new StreetError(
        t("De daglimiet is bereikt. Probeer het na middernacht in Californië opnieuw."),
      );
    if (!response.ok) throw unavailable;
    const usage = await response.json();
    if (usage.allowed !== true || !Number.isInteger(usage.remaining))
      throw unavailable;
    return () => t("Vandaag nog {remaining} van {limit} rondes", { remaining: usage.remaining, limit: usage.limit });
  } catch (error) {
    throw error instanceof StreetError ? error : unavailable;
  }
}

let configured = false;
type AuthHandler = (error: StreetError) => void;
const pendingLookups = new Set<AbortController>();
let viewerFailure: AuthHandler | undefined;
let waitingError: StreetError | undefined;

// Maps can report an authentication failure during lookup, while peers are
// getting ready, or after the viewer has been mounted.
function authFailure() {
  const error = new StreetError(t("Controleer je Maps-sleutel en facturering."));
  if (pendingLookups.size) {
    for (const lookup of pendingLookups) lookup.abort(error);
  } else if (viewerFailure) {
    const handler = viewerFailure;
    queueMicrotask(() => { if (viewerFailure === handler) handler(error); });
  } else {
    waitingError = error;
  }
}

function configureMaps() {
  if (!configured) {
    Object.assign(window, { gm_authFailure: authFailure });
    setOptions({ key, language: locale.split("-")[0] });
    configured = true;
  }
}

export async function loadMapLibraries() {
  configureMaps();
  await Promise.all([importLibrary("maps"), importLibrary("marker")]);
}

export function createGuessMap(root: HTMLElement, place: (point: Point) => void) {
  const map = new google.maps.Map(root, {
    disableDefaultUI: true,
    zoomControl: true,
    gestureHandling: "greedy",
    clickableIcons: false,
  });
  map.addListener("click", (e: google.maps.MapMouseEvent) => {
    if (e.latLng) place(e.latLng.toJSON());
  });
  return map;
}

export function centreGuessMap(map: google.maps.Map, region = "Wereld") {
  map.setCenter(
    region === "Nederland"
      ? { lat: 52.2, lng: 5.4 }
      : region === "Europa"
        ? { lat: 50, lng: 10 }
        : { lat: 20, lng: 0 },
  );
  map.setZoom(region === "Nederland" ? 6 : region === "Europa" ? 3 : 1);
}

type Target = Point | Place[] | string | ((tried: WorldArea[]) => WorldArea);

let starts: Point[] = [];
export function loadStartHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(startsKey) ?? "[]");
    if (Array.isArray(saved)) starts = saved.filter(p => Number.isFinite(p?.lat) && Number.isFinite(p?.lng)).slice(-historyLimit);
  } catch { /* Session history is enough when storage is disabled. */ }
}
loadStartHistory();
window.addEventListener("storage", event => {
  if (event.key === startsKey || event.key === null) loadStartHistory();
});

export function clearStartHistory() {
  starts = [];
  try {
    localStorage.removeItem(startsKey);
    return true;
  } catch { return false; }
}

export function rememberStart(actual: Point) {
  starts = [...starts, actual].slice(-historyLimit);
  try { localStorage.setItem(startsKey, JSON.stringify(starts)); } catch { /* Session only. */ }
}

type CheckCountry = (country: string, actual: Point) => boolean;
async function lookup(source: Target, withMap: boolean, signal: AbortSignal, random: () => number, avoidRecent: boolean, checkCountry?: CheckCountry) {
  let tooClose = false;
  configureMaps();
  await Promise.all([
    importLibrary("streetView"),
    withMap && loadMapLibraries(),
  ]);
  const service = new google.maps.StreetViewService();
  const tried: WorldArea[] = [];
  const attempts = Array.isArray(source) ? Math.min(3, source.length) : typeof source === "function" ? 3 : 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    signal.throwIfAborted();
    const area = typeof source === "function" ? source(tried) : undefined;
    const place = Array.isArray(source) ? source[attempt] : undefined;
    const listed = place && "code" in place ? place as ListArea : undefined;
    const target = listed ? listPoint(listed, random, starts) : Array.isArray(source) ? source[attempt]
      : area?.kind === "road" ? worldRoadPoint(area, await countryRoads(area.country), random)
      : typeof source === "function" ? searchPoint(area!, random) : source;
    signal.throwIfAborted();
    const radius = area ? 1500 : 800;
    if (area) tried.push(area);
    try {
      const { data } = await service.getPanorama(typeof target === "string"
        ? { pano: target }
        : {
            location: { lat: target.lat, lng: target.lng },
            radius,
            preference: place ? "nearest" : "best",
            sources: [google.maps.StreetViewSource.GOOGLE, google.maps.StreetViewSource.OUTDOOR],
          });
      const pano = data.location?.pano;
      const actual = data.location?.latLng?.toJSON();
      if (!pano || !actual || (typeof target === "string" && target !== pano))
        throw new StreetError(t("Het startpanorama is niet beschikbaar."));
      // Only accept connected imagery. Guests must load the exact host panorama.
      if (typeof target !== "string" && !data.links?.some(link => link.pano && link.pano !== pano)) continue;
      if (area && checkCountry && !checkCountry(area.country, actual)) continue;
      if (listed && !insideArea(listed, actual)) continue;
      if (place && typeof target !== "string" && distance(target, actual) * 1000 > radius) continue;
      if (avoidRecent && !freshStart(actual, starts)) {
        tooClose = true;
        continue;
      }
      return { pano, actual, area, place };
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? error.code : error;
      if ((!area && !place) || !/\bZERO_RESULTS\b/.test(String(code))) throw error;
    }
  }
  if (tooClose) throw new StreetError(t("Geen nieuwe plek op minstens {n} m afstand gevonden. Kies een groter gebied.", { n: separationMetres }));
  throw new StreetError(t("Geen buitenbeelden gevonden. Probeer opnieuw."));
}

// Each player must reserve locally, even when looking up a shared panorama ID.
export async function prepareStreet(target: Target, withMap = false, random = Math.random, daily = false, checkCountry?: CheckCountry) {
  if (!hasStreet) throw new StreetError(t("Deze speler heeft geen lokale Street View-sleutel."));
  const quota = await checkQuota(true);
  const indicator = document.getElementById("quota-remaining");
  if (indicator) translatedText(indicator, quota);
  const controller = new AbortController();
  waitingError = undefined;
  pendingLookups.add(controller);
  const timer = window.setTimeout(
    () => controller.abort(new StreetError(t("Street View reageert niet. Probeer het later opnieuw."))), 20000,
  );
  const failure = new Promise<never>((_, reject) => {
    controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true });
  });
  try {
    // Daily starts and guests must load the same place regardless of local history.
    const avoidRecent = !daily && (Array.isArray(target) || typeof target === "function");
    return await Promise.race([lookup(target, withMap, controller.signal, random, avoidRecent, checkCountry), failure]);
  } catch (error) {
    if (error instanceof StreetError) throw error;
    throw new StreetError(t("Street View kon het startbeeld niet laden. Controleer je verbinding en Maps-sleutel."));
  } finally {
    pendingLookups.delete(controller);
    clearTimeout(timer);
  }
}

const streetOptions: google.maps.StreetViewPanoramaOptions = {
  motionTracking: false,
  motionTrackingControl: false,
  imageDateControl: false,
  addressControl: false,
  showRoadLabels: false,
  enableCloseButton: false,
  fullscreenControl: false,
};

export type StreetView = { pano: string; heading: number; pitch: number; zoom: number };

function trackSteps(street: google.maps.StreetViewPanorama, start: string, step: () => void, controls: HTMLElement, heading: number) {
  const back = document.createElement("button");
  back.className = "return-start";
  back.type = "button";
  back.hidden = true;
  translatedText(back, () => t("Terug naar startplek"));
  controls.append(back);
  back.onclick = () => {
    previous = start;
    back.hidden = true;
    street.setPano(start);
    street.setPov({ heading, pitch: 0 });
    street.setZoom(1);
  };
  let previous = start;
  const listener = street.addListener("pano_changed", () => {
    const current = street.getPano();
    if (!current) return;
    back.hidden = current === start;
    if (current === previous) return;
    previous = current;
    step();
  });
  return {
    follow(pano: string) { previous = pano; },
    stop() { listener.remove(); back.remove(); },
  };
}

export function showStreet(root: HTMLElement, pano: string, step = () => {}, controls?: HTMLElement,
  onFailure?: AuthHandler, movement?: string, heading = 0) {
  const container = document.createElement("div");
  container.style.height = movement ? "100%" : "clamp(240px, 42svh, 540px)";
  container.style.isolation = "isolate";
  root.inert = movement === "still";
  root.replaceChildren(container);
  const walk = !movement || movement === "walk";
  const street = new google.maps.StreetViewPanorama(container, {
    clickToGo: walk, linksControl: walk,
    ...streetOptions, pano, pov: { heading, pitch: 0 }, zoom: 1, visible: true,
  });
  const handler: AuthHandler = error => onFailure?.(error);
  viewerFailure = handler;
  if (waitingError) {
    const error = waitingError;
    waitingError = undefined;
    queueMicrotask(() => { if (viewerFailure === handler) handler(error); });
  }
  const track = (id: string) => walk && controls ? trackSteps(street, id, step, controls, heading) : undefined;
  let tracker = track(pano);
  function stopTracking() {
    tracker?.stop();
    tracker = undefined;
  }
  return {
    stopTracking,
    restart(id: string) {
      stopTracking();
      street.setPano(id);
      street.setPov({ heading, pitch: 0 });
      street.setZoom(1);
      tracker = track(id);
    },
    view(): StreetView {
      const { heading, pitch } = street.getPov();
      return { pano: street.getPano(), heading, pitch, zoom: street.getZoom() };
    },
    follow({ pano, heading, pitch, zoom }: StreetView) {
      if (typeof pano !== "string" || !pano || pano.length > 512 ||
          ![heading, pitch, zoom].every(Number.isFinite) ||
          Math.abs(pitch) > 90 || zoom < 0 || zoom > 10) return;
      tracker?.follow(pano);
      if (pano !== street.getPano()) street.setPano(pano);
      street.setPov({ heading, pitch });
      street.setZoom(zoom);
    },
    close() {
      if (viewerFailure === handler) viewerFailure = undefined;
      stopTracking();
      street.setVisible(false);
      container.remove();
    },
  };
}
