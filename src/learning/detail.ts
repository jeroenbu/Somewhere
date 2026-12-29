import atlasUrl from "world-atlas/countries-50m.json?url";
import { useDetailedAtlas } from "./countries.ts";

// Fetch the detailed map only when learning features need it. Keep practice available offline.
let ready: Promise<void> | undefined;
export function prepareAtlas() {
  return ready ??= Promise.resolve()
    .then(() => fetch(atlasUrl, { signal: AbortSignal.timeout?.(6000) }))
    .then(response => {
      if (!response.ok) throw new Error("Country atlas unavailable");
      return response.json();
    })
    .then(useDetailedAtlas)
    .catch(() => { ready = undefined; });
}
