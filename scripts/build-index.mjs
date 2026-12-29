import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { cityZone, insideArea } from "../src/game/game.ts";
import { worldAreas } from "../src/game/locations.ts";

const data = file => new URL("../data/" + file + ".bin", import.meta.url);
const read = file => JSON.parse(gunzipSync(readFileSync(data(file))));
const localities = read("localities").map(({ boundary, ...town }) => town);
const regions = read("regions").filter(r => r.ids.length || r.segments).map(({ boundary, ...region }) => {
  const anchors = {};
  for (const id of region.ids) {
    const area = worldAreas[id];
    if (area.kind !== "city" && area.kind !== "town") continue;
    anchors[id] = cityZone(area).anchors.flatMap((p, i) => insideArea({ boundary }, p) ? [i] : []);
  }
  return { ...region, anchors };
});
writeFileSync(data("area-index"), gzipSync(JSON.stringify({ localities, regions })));
