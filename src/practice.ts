import { t, localize } from "./i18n/i18n.ts";
import { geoCircle, geoEquirectangular, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import atlas from "world-atlas/countries-110m.json";
import { earthRadius, type SearchCircle, type Point } from "./game/game.ts";

export const texel = { lat: 53.182, lng: 4.855 };
export const projection = geoEquirectangular()
  .scale(360 / Math.PI)
  .translate([360, 180]);
const data = atlas as unknown as Topology<{ countries: GeometryCollection }>;
const path = geoPath(projection);
export const outline = path(feature(data, data.objects.countries));

export type MapMarker = Point & { color?: string; number?: number; team?: boolean };

export function markerLabel(marker: MapMarker, fallback: number) {
  return (marker.team ? "T" : "") + (marker.number ?? fallback);
}

export function renderMap(
  root: HTMLElement,
  place: (p: Point) => void,
  pin?: Point,
  actual?: Point,
  radius = 0,
  others: MapMarker[] = [],
  probes: (SearchCircle & { color: string })[] = [],
) {
  function dot(p: Point, color: string, label = "") {
    const [x, y] = projection([p.lng, p.lat])!;
    return `<g transform="translate(${x} ${y})">
      <circle r="${label ? 12 : 7}" fill="${color}" stroke="white" stroke-width="2"/>
      <text fill="white" text-anchor="middle" y="5" font-size="14">${label}</text>
    </g>`;
  }
  const area = pin && radius > 0
    ? geoCircle().center([pin.lng, pin.lat]).radius(radius / earthRadius * 180 / Math.PI)()
    : null;
  root.innerHTML = `<svg class="atlas" viewBox="0 0 720 360" aria-label="${t("Wereldkaart")}">
    <path fill="#fff5da" stroke="#90a99e" stroke-width=".6" d="${outline}"/>
    ${area ? `<path d="${path(area)}" fill="#124a4633" stroke="#124a46" stroke-width="2"/>` : ""}
    ${probes.map(({ center, radius, color }) => {
      const circle = geoCircle().center([center.lng, center.lat]).radius(radius / earthRadius * 180 / Math.PI)();
      return `<path d="${path(circle)}" fill="${color}" fill-opacity=".12" stroke="${color}" stroke-width="2"/>`;
    }).join("")}
    ${pin ? dot(pin, "#124a46", "?") : ""}
    ${others.map((p, i) => dot(p, p.color ?? "#384f87", markerLabel(p, i + 1))).join("")}
    ${actual ? dot(actual, "#b63819", "!") : ""}
  </svg>`;
  const svg = root.querySelector("svg")!;
  localize(svg, () => svg.setAttribute("aria-label", t("Wereldkaart")));
  svg.onclick = (e) => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.getScreenCTM()!.inverse(),
    );
    if (p.x < 0 || p.x > 720 || p.y < 0 || p.y > 360) return;
    const [lng, lat] = projection.invert!([p.x, p.y])!;
    place({ lat, lng });
  };
}
