// A horizontal line crosses alternate interior and exterior intervals, including holes.
// Keep the midpoint of the widest interior span near the centre of any component.
export function interiorPoint(polygons) {
  let widest = 0;
  let point;
  for (const polygon of polygons) {
    let south = Infinity, north = -Infinity;
    for (const [, y] of polygon[0]) {
      south = Math.min(south, y);
      north = Math.max(north, y);
    }
    for (const fraction of [0.5, 0.3, 0.7]) {
      const y = south + fraction * (north - south);
      const crossings = [];
      for (const ring of polygon) {
        for (let i = 1; i < ring.length; i++) {
          const [a, b] = ring[i - 1], [c, d] = ring[i];
          if ((b > y) !== (d > y)) crossings.push(a + (c - a) * (y - b) / (d - b));
        }
      }
      crossings.sort((a,b) => a - b);
      for (let i = 1; i < crossings.length; i += 2) {
        const width = crossings[i] - crossings[i - 1];
        if (width > widest) {
          widest = width;
          point = [crossings[i - 1] + width / 2, y];
        }
      }
    }
  }
  if (!point) throw Error("Empty neighbourhood");
  return point;
}

// Reduce consecutive near-collinear vertices to a few metres for offline use.
// Flat coordinates in 1e-5 degrees keep the local boundary file compact.
export function outline(ring) {
  const points = ring.map(([x, y]) => [Math.round(x * 1e5), Math.round(y * 1e5)]);
  const result = [];
  function simplify(start, end) {
    const [x, y] = points[start];
    const dx = points[end][0] - x, dy = points[end][1] - y;
    const length = dx * dx + dy * dy;
    let max = 9, index;
    for (let i = start + 1; i < end; i++) {
      const px = points[i][0] - x, py = points[i][1] - y;
      const t = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0;
      const d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (d > max) { max = d; index = i; }
    }
    if (index) {
      simplify(start, index);
      simplify(index, end);
    } else result.push(x, y);
  }
  simplify(0, points.length - 1);
  return result;
}
