import type { Point } from "./game/game.ts";
import { createGuessMap, centreGuessMap } from "./panorama.ts";
import { renderMap } from "./practice.ts";
import { t, translatedText, localize, locale } from "./i18n/i18n.ts";

type Bounds = { west: number; east: number; north: number; south: number };
export interface GuessMap {
  start(bounds?: Bounds): void;
  // Closer in on a part of the map. With keep, players who already look closer keep their view.
  zoom(bounds: Bounds, keep: boolean): void;
  mark(pin: Point | undefined): void;
  reveal(actual: Point, pin?: Point, overview?: boolean): void;
}

export function googleGuessMap(root: HTMLElement, place: (point: Point) => void): GuessMap {
  const map = createGuessMap(root, place);
  let marker: google.maps.Marker | undefined;
  let answer: google.maps.Marker | undefined;
  // The round summary takes some room from the map, so fit the pins again at the new
  // size. Google Maps notices that size a moment later. Players who move the map keep their view.
  let refit: (() => void) | undefined;
  let timer: number | undefined;
  let fitted = "";
  const size = () => root.clientWidth + "x" + root.clientHeight;
  new ResizeObserver(() => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { if (size() !== fitted) refit?.(); }, 150);
  }).observe(root);
  for (const event of ["pointerdown", "wheel"]) root.addEventListener(event, () => { refit = undefined; }, { capture: true, passive: true });
  // Escape and M change the size of the map themselves.
  root.addEventListener("keydown", event => {
    if (/^(Arrow.*|[-+=]|Enter| )$/.test(event.key)) refit = undefined;
  }, true);
  return {
    start(bounds) {
      refit = undefined;
      marker?.setMap(null);
      answer?.setMap(null);
      if (bounds) map.fitBounds(bounds, 28);
      else centreGuessMap(map);
    },
    zoom(bounds, keep) {
      const view = map.getBounds()?.toJSON();
      const span = ({ west, east }: Bounds) => (east - west + 360) % 360;
      const inside = keep && view && view.south >= bounds.south && view.north <= bounds.north
        && (view.west - bounds.west + 360) % 360 + span(view) <= span(bounds);
      if (!inside) map.fitBounds(bounds, 28);
    },
    mark(pin) {
      marker?.setMap(null);
      marker = pin ? new google.maps.Marker({ map, position: pin, label: "?" }) : undefined;
    },
    reveal(actual, pin, overview) {
      answer = new google.maps.Marker({ map, position: actual, label: "!" });
      const bounds = new google.maps.LatLngBounds().extend(actual);
      if (pin) bounds.extend(pin);
      // A single point or two nearby pins would otherwise zoom down to street level.
      if (overview || !pin) {
        const margin = 1.5;
        bounds.extend({ lat: Math.max(-90, actual.lat - margin), lng: actual.lng });
        bounds.extend({ lat: Math.min(90, actual.lat + margin), lng: actual.lng });
      }
      refit = () => {
        fitted = size();
        map.fitBounds(bounds, 45);
      };
      refit();
    },
  };
}

export function illustratedGuessMap(root: HTMLElement, place: (point: Point) => void): GuessMap {
  return {
    start() { renderMap(root, place); },
    zoom() { /* This map always shows the whole world. */ },
    mark(pin) { renderMap(root, place, pin); },
    reveal(actual, pin) { renderMap(root, place, pin, actual); },
  };
}

export function mapControls(large: boolean, place: (point: Point) => void, current: () => Point | undefined,
  origin: () => Point = () => ({ lat: 0, lng: 0 })) {
  const root = document.getElementById("map")!;
  root.tabIndex = 0;
  root.setAttribute("role", "group");
  const coordinates = document.createElement("output");
  coordinates.className = "map-position";
  root.after(coordinates);
  root.addEventListener("blur", () => translatedText(coordinates, () => ""));
  localize(root, () => root.setAttribute("aria-label", t("Pijltjes verplaatsen de speld. Shift voor kleine stappen. Enter bevestigt.")));
  root.addEventListener("keydown", event => {
    if (event.target !== root || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) document.getElementById("guess")!.click();
      return;
    }
    const step = event.shiftKey ? 0.1 : 2;
    const dx = Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
    const dy = Number(event.key === "ArrowUp") - Number(event.key === "ArrowDown");
    if (!dx && !dy) return;
    event.preventDefault();
    const pin = current() ?? origin();
    place({ lat: Math.max(-90, Math.min(90, pin.lat + dy * step)), lng: ((pin.lng + dx * step + 540) % 360) - 180 });
    const point = current();
    if (point) translatedText(coordinates, () => [point.lat, point.lng]
      .map(n => n.toLocaleString(locale, { maximumFractionDigits: 2 }) + "°").join(" · "));
  });
  const panel = document.getElementById("panel")!;
  const toggle = document.getElementById("expand-map")!;
  const fold = document.getElementById("fold-map")!;
  function collapse(value: boolean) {
    panel.classList.toggle("folded", value);
    fold.setAttribute("aria-expanded", String(!value));
    translatedText(fold, () => t(value ? "Kaart tonen" : "Kaart inklappen"));
  }
  collapse(false);
  fold.onclick = () => collapse(!panel.classList.contains("folded"));
  function expand(value: boolean) {
    collapse(false);
    panel.classList.toggle("expanded", value);
    toggle.setAttribute("aria-expanded", String(value));
    translatedText(toggle, () => t(value ? "Kaart verkleinen" : "Kaart vergroten"));
  }
  expand(large);
  toggle.onclick = () => expand(!panel.classList.contains("expanded"));
  document.addEventListener("keydown", event => {
    if (event.ctrlKey || event.altKey || event.metaKey || event.repeat || event.defaultPrevented ||
        document.getElementById("game")!.hidden ||
        (event.target as Element).closest("input,textarea,select,[contenteditable=true]")) return;
    const key = event.key.toLowerCase();
    if (key === "escape") expand(false);
    if (key === "m") toggle.click();
    if (key === "enter" && event.target === document.body) document.getElementById("guess")!.click();
    if (document.getElementById("hints")!.hidden) return;
    if (key === "h") {
      collapse(false);
      document.querySelector<HTMLButtonElement>("#hints > button:not(.return-start)")?.click();
    }
    if (key === "r") document.querySelector<HTMLButtonElement>("#hints .return-start:not([hidden])")?.click();
  });
  return () => collapse(false);
}
