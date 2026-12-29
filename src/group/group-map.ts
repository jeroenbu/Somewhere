import { centreGuessMap, createGuessMap } from "../panorama.ts";
import type { Point, SearchCircle } from "../game/game.ts";

export function groupMap(root: HTMLElement, place: (point: Point) => void) {
  const map = createGuessMap(root, place);
  let circles: google.maps.Circle[] = [];
  let markers: google.maps.Marker[] = [];
  return {
    reset() { centreGuessMap(map); },
    draw(pin: Point | undefined, players: (Point & { color: string; number: number })[], actual?: Point, probes: (SearchCircle & { color: string })[] = []) {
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
      for (const player of players) mark(player, String(player.number), player.color);
      if (actual) {
        mark(actual, "!");
        map.fitBounds(bounds, 40);
      }
    },
  };
}
