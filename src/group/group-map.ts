import { markerLabel, type MapMarker } from "../practice.ts";
import { centreGuessMap, createGuessMap } from "../panorama.ts";
import type { Point, SearchCircle } from "../game/game.ts";

export function groupMap(root: HTMLElement, place: (point: Point) => void) {
  const map = createGuessMap(root, place);
  let circles: google.maps.Circle[] = [];
  let markers: google.maps.Marker[] = [];
  return {
    reset() { centreGuessMap(map); },
    focus(point: Point) {
      map.setCenter({ lat: point.lat, lng: point.lng });
      map.setZoom(5);
    },
    // The guide sees the answer during the round without the map refitting on every update.
    draw(pin: Point | undefined, players: MapMarker[], actual?: Point,
      probes: (SearchCircle & { color: string })[] = [], fit = true) {
      circles.forEach(circle => circle.setMap(null));
      circles = probes.map(({ center, radius, color }) => new google.maps.Circle({
        map, center, radius: radius * 1000, clickable: false, strokeColor: color,
        fillColor: color, fillOpacity: 0.12, strokeWeight: 2,
      }));
      markers.forEach(marker => marker.setMap(null));
      markers = [];
      const bounds = new google.maps.LatLngBounds();
      function mark(point: Point, label: string, color?: string) {
        const position = { lat: point.lat, lng: point.lng };
        bounds.extend(position);
        markers.push(new google.maps.Marker({
          map, position, label: color ? { text: label, color: "white" } : label,
          ...(color && { icon: { path: google.maps.SymbolPath.CIRCLE, scale: 13,
            fillColor: color, fillOpacity: 1, strokeColor: "white", strokeWeight: 2 } }),
        }));
      }
      if (pin) mark(pin, "?");
      players.forEach((player, index) => mark(player, markerLabel(player, index + 1), player.color));
      if (actual) {
        mark(actual, "!");
        if (fit) map.fitBounds(bounds, 40);
      }
    },
  };
}
