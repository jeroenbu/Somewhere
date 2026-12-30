import { startsKey } from "./settings/keys.ts";
import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import { countryRoads, type ListArea, type Place, type WorldArea } from "./game/locations.ts";
import { ahead, jump, worldRoadPoint, spacing, historyLimit, separationMetres, listPoint, insideArea, distance, searchPoint, type Point } from "./game/game.ts";
import { locale, localize, t, translatedText } from "./i18n/i18n.ts";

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

export function centreGuessMap(map: google.maps.Map) {
  map.setCenter({ lat: 20, lng: 0 });
  map.setZoom(1);
}

type Target = Point | Place[] | string | ((tried: WorldArea[]) => WorldArea);

// Google allows keeping panorama IDs, not the coordinates that come with them. So the history
// holds our own search point beside the ID. The exact spots stay in memory for this page.
type Start = Point & { pano?: string };
let starts: Start[] = [];
let visited: Point[] = [];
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
  visited = [];
  try {
    localStorage.removeItem(startsKey);
    return true;
  } catch { return false; }
}

export function rememberStart({ near, pano, actual }: { near: Point; pano: string; actual: Point }) {
  starts = [...starts, { lat: near.lat, lng: near.lng, pano }].slice(-historyLimit);
  visited = [...visited, actual].slice(-historyLimit);
  try { localStorage.setItem(startsKey, JSON.stringify(starts)); } catch { /* Session only. */ }
}

const lookupLimit = 20000;
type CheckCountry = (country: string, actual: Point) => boolean;
async function lookup(source: Target, withMap: boolean, signal: AbortSignal, random: () => number, avoidRecent: boolean, checkCountry?: CheckCountry, separation = separationMetres) {
  // The start farthest from earlier ones, for when nothing new turns up.
  let familiar: { pano: string; actual: Point; near?: Point; area?: WorldArea; place?: Place; metres: number } | undefined;
  const recent = [...starts, ...visited];
  // Once there is one, a slow or failing search is no reason to lose the round.
  let patience: Promise<never> | undefined;
  const began = performance.now();
  configureMaps();
  await Promise.all([
    importLibrary("streetView"),
    withMap && loadMapLibraries(),
  ]);
  const service = new google.maps.StreetViewService();
  const tried: WorldArea[] = [];
  const attempts = Array.isArray(source) ? Math.min(3, source.length) : typeof source === "function" ? 3 : 1;
  // Search a chosen area longer before settling for a familiar spot.
  const more = () => familiar && Array.isArray(source) && "code" in source[0] ? 6 : attempts;
  for (let attempt = 0; attempt < more(); attempt++) {
    signal.throwIfAborted();
    const area = typeof source === "function" ? source(tried) : undefined;
    const place = Array.isArray(source) ? source[attempt % source.length] : undefined;
    const listed = place && "code" in place ? place as ListArea : undefined;
    if (area) tried.push(area);
    try {
      const target = listed ? listPoint(listed, random, recent, separation) : Array.isArray(source) ? place!
        : area?.kind === "road" ? worldRoadPoint(area, await countryRoads(area.country), random)
        : typeof source === "function" ? searchPoint(area!, random) : source;
      signal.throwIfAborted();
      const radius = area ? 1500 : 800;
      const search = service.getPanorama(typeof target === "string"
        ? { pano: target }
        : {
            location: { lat: target.lat, lng: target.lng },
            radius,
            preference: place ? "nearest" : "best",
            sources: [google.maps.StreetViewSource.GOOGLE, google.maps.StreetViewSource.OUTDOOR],
          });
      const { data } = await (patience ? Promise.race([search, patience]) : search);
      const pano = data.location?.pano;
      const actual = data.location?.latLng?.toJSON();
      if (!pano || !actual || (typeof target === "string" && target !== pano))
        throw new StreetError(t("Het startpanorama is niet beschikbaar."));
      // Only accept connected imagery. Guests must load the exact host panorama.
      if (typeof target !== "string" && !data.links?.some(link => link.pano && link.pano !== pano)) continue;
      if (area && checkCountry && !checkCountry(area.country, actual)) continue;
      if (listed && !insideArea(listed, actual)) continue;
      if (place && typeof target !== "string" && distance(target, actual) * 1000 > radius) continue;
      // Our own point in the neighbourhood, unless a player shared the panorama.
      const near = typeof target === "string" ? undefined : { lat: target.lat, lng: target.lng };
      const metres = !avoidRecent ? Infinity : starts.some(start => start.pano === pano) ? 0 : spacing(actual, recent);
      if (metres < separation) {
        if (!familiar || metres > familiar.metres) familiar = { pano, actual, near, area, place, metres };
        if (!patience) {
          patience = new Promise((_, reject) => window.setTimeout(reject, Math.min(5000, lookupLimit - 1500 - (performance.now() - began))));
          patience.catch(() => { /* The lookup may have ended by then. */ });
        }
        continue;
      }
      return { pano, actual, near, area, place };
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? error.code : error;
      if ((area || place) && /\bZERO_RESULTS\b/.test(String(code))) continue;
      if (familiar && !signal.aborted && !/\bREQUEST_DENIED\b/.test(String(code))) return familiar;
      throw error;
    }
  }
  if (familiar) return familiar;
  throw new StreetError(t("Geen buitenbeelden gevonden. Probeer opnieuw."));
}

// Each player must reserve locally, even when looking up a shared panorama ID.
export async function prepareStreet(target: Target, withMap = false, random = Math.random, daily = false, checkCountry?: CheckCountry, separation?: number) {
  if (!hasStreet) throw new StreetError(t("Deze speler heeft geen lokale Street View-sleutel."));
  const quota = await checkQuota(true);
  const indicator = document.getElementById("quota-remaining");
  if (indicator) translatedText(indicator, quota);
  const controller = new AbortController();
  waitingError = undefined;
  pendingLookups.add(controller);
  const timer = window.setTimeout(
    () => controller.abort(new StreetError(t("Street View reageert niet. Probeer het later opnieuw."))), lookupLimit,
  );
  const failure = new Promise<never>((_, reject) => {
    controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true });
  });
  try {
    // Daily starts and guests must load the same place regardless of local history.
    const avoidRecent = !daily && (Array.isArray(target) || typeof target === "function");
    return await Promise.race([lookup(target, withMap, controller.signal, random, avoidRecent, checkCountry, separation), failure]);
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

type Step = (cost: number) => void;

// One translucent button over the panorama: it jumps the way the player looks.
function jumpControls(street: google.maps.StreetViewPanorama, charged: boolean, move: (pano: string, cost: number) => void) {
  const { metres, cost } = jump;
  const box = document.createElement("div");
  box.className = "jump";
  const button = document.createElement("button");
  button.type = "button";
  const arrow = document.createElement("span");
  arrow.setAttribute("aria-hidden", "true");
  arrow.textContent = "↑";
  const text = document.createElement("span");
  button.append(arrow, text);
  localize(button, () => {
    text.textContent = metres + " m" + (charged ? " · −" + cost : "");
    button.title = charged ? t("Spring {metres} m vooruit · −{cost} punten", { metres, cost })
      : t("Spring {metres} m vooruit", { metres });
    button.setAttribute("aria-label", button.title);
  });
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  box.append(button, status);
  let generation = 0;
  let busy = false;
  function reset() {
    generation++;
    busy = false;
    box.removeAttribute("aria-busy");
    button.removeAttribute("aria-disabled");
    translatedText(status, () => "");
  }
  button.onclick = async () => {
    const origin = street.getPosition()?.toJSON();
    if (!origin || busy || box.hidden) return;
    const request = ++generation;
    const view = street.getPov();
    const location = ahead(origin, view.heading, metres);
    const radius = Math.min(120, metres / 4);
    busy = true;
    box.setAttribute("aria-busy", "true");
    button.setAttribute("aria-disabled", "true");
    translatedText(status, () => t("Zoeken…"));
    let timer: number | undefined;
    try {
      const response = new google.maps.StreetViewService().getPanorama({
        location, radius, preference: "nearest",
        sources: [google.maps.StreetViewSource.GOOGLE, google.maps.StreetViewSource.OUTDOOR],
      });
      const { data } = await Promise.race([response, new Promise<never>((_, reject) => {
        timer = window.setTimeout(reject, 8000);
      })]);
      if (generation !== request) return;
      const id = data.location?.pano;
      const point = data.location?.latLng?.toJSON();
      if (!id || id === street.getPano() || !point || distance(point, location) * 1000 > radius
        || !data.links?.some(link => link.pano && link.pano !== id)) throw Error("No suitable panorama");
      if (!box.hidden && box.isConnected) {
        move(id, cost);
        street.setPov(view);
      }
      reset();
    } catch {
      if (generation !== request) return;
      reset();
      translatedText(status, () => t("Geen straatbeeld gevonden. Probeer een andere richting."));
    } finally {
      window.clearTimeout(timer);
    }
  };
  return { box, reset };
}

function trackSteps(street: google.maps.StreetViewPanorama, start: string, step: Step | undefined, controls: HTMLElement,
  overlay: HTMLElement) {
  const back = document.createElement("button");
  back.className = "return-start";
  back.type = "button";
  back.hidden = true;
  translatedText(back, () => t("Terug naar startplek"));
  let pending: { id: string; cost: number } | undefined;
  const jump = jumpControls(street, !!step, (id, cost) => {
    pending = { id, cost };
    street.setPano(id);
  });
  controls.append(back);
  overlay.append(jump.box);
  back.onclick = () => {
    jump.reset();
    pending = undefined;
    previous = start;
    back.hidden = true;
    street.setPano(start);
    street.setPov({ heading: 0, pitch: 0 });
    street.setZoom(1);
  };
  let previous = start;
  const listener = street.addListener("pano_changed", () => {
    const current = street.getPano();
    if (!current) return;
    back.hidden = current === start;
    if (current === previous) return;
    previous = current;
    jump.reset();
    const cost = pending?.id === current ? pending.cost : 1;
    pending = undefined;
    step?.(cost);
  });
  return {
    follow(pano: string) { jump.reset(); pending = undefined; previous = pano; },
    stop() { jump.reset(); listener.remove(); back.remove(); jump.box.remove(); },
  };
}

export function showStreet(root: HTMLElement, pano: string, step?: Step, controls?: HTMLElement,
  onFailure?: AuthHandler, movement?: string) {
  const container = document.createElement("div");
  container.style.height = movement ? "100%" : "clamp(240px, 42svh, 540px)";
  container.style.isolation = "isolate";
  root.inert = movement === "still";
  root.replaceChildren(container);
  const walk = !movement || movement === "walk";
  const street = new google.maps.StreetViewPanorama(container, {
    clickToGo: walk, linksControl: walk,
    ...streetOptions, pano, pov: { heading: 0, pitch: 0 }, zoom: 1, visible: true,
  });
  const handler: AuthHandler = error => onFailure?.(error);
  viewerFailure = handler;
  if (waitingError) {
    const error = waitingError;
    waitingError = undefined;
    queueMicrotask(() => { if (viewerFailure === handler) handler(error); });
  }
  const track = (id: string) => walk && controls ? trackSteps(street, id, step, controls, root) : undefined;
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
      street.setPov({ heading: 0, pitch: 0 });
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
