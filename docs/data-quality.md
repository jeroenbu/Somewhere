# Offline data quality

The game ships its place catalogues as offline files under [data](../data). [tests/unit/catalogue-quality.test.mjs](../tests/unit/catalogue-quality.test.mjs) guards their quality so a bad regeneration cannot reach players. Run it with `node --test tests/unit/catalogue-quality.test.mjs`, or as part of `npm test`.

## Files and invariants

| File | Format | Produced by | Invariants |
| --- | --- | --- | --- |
| [world.json](../data/world.json) | JSON array of `{continent, country, kind, points}` | [build-world.mjs](../scripts/build-world.mjs) | One group per country and kind; no duplicate points or coordinates within a country; valid kinds and coordinates; every country has a city or town |
| [netherlands.json](../data/netherlands.json) | JSON array of municipalities with `[code, name, lat, lng, density]` areas | [build-netherlands.mjs](../scripts/build-netherlands.mjs) | Unique area codes; codes match the boundary file exactly in both directions |
| [nl-boundaries.bin](../data/nl-boundaries.bin) | Gzipped JSON `Record<code, ring[]>` | [build-netherlands.mjs](../scripts/build-netherlands.mjs) | Keys equal the area codes in `netherlands.json` |
| [localities.bin](../data/localities.bin) | Gzipped JSON array of BAG localities | [build-areas.mjs](../scripts/build-areas.mjs) | Unique `BAG:` ids; well-formed boundary rings; every `codes` entry exists in `netherlands.json` |
| [regions.bin](../data/regions.bin) | Gzipped JSON array of regions with `ids` into the world catalogue | [build-areas.mjs](../scripts/build-areas.mjs) | Unique `NE:` ids; every `ids` entry is a valid world area index; names corrected and told apart by [region-names.mjs](../scripts/region-names.mjs) |
| [area-index.bin](../data/area-index.bin) | Gzipped JSON `{localities, regions}` used for search | [build-index.mjs](../scripts/build-index.mjs) | Same id checks as `regions.bin`; no two regions of a country share a translated name; each region's `anchors` key is one of its `ids` and only lists city-zone anchor positions (0–4) |
| [roads.bin](../data/roads.bin), [roads/*.bin](../data/roads) | Gzipped JSON road packs per country | [build-roads.mjs](../scripts/build-roads.mjs) | Covered by the pack checks in [game.test.mjs](../tests/unit/game.test.mjs) |

Coverage rules: the region index covers exactly the non-Dutch world countries, every continent has regions, and at most 1% of non-Dutch world areas may stay unmatched (islands and overseas exclaves).

## Size budgets

Budgets use byte counts to avoid machine-dependent timings. The search index and the world catalogue have file-size budgets, and the build test compiles in memory with `write: false` (CI runs `npm test` before `npm run build`, so `dist/` is not available) and budgets the emitted script and style bytes.

| Budget | Baseline (ff0b939, build output 2026-12-30) | Limit |
| --- | --- | --- |
| `data/area-index.bin` | 214,610 B | 256 KiB |
| `data/world.json` | 301,425 B | 384 KiB |
| Indexed localities / regions | 2,503 / 1,819 | at least 2,400 / 1,000 |
| Total JS+CSS build output | 798 kB | 832 KiB |
| Largest single build chunk | 283,357 B | 320 KiB |
| `index.html` | 5,055 B | 8 KiB |

## When a check fails

1. Regenerate the affected file with the corresponding script above. Regeneration can contact public dataset providers. Follow the regeneration steps in the [README](../README.md).
2. If world area IDs changed, append a new release to [version.ts](../src/game/version.ts) so older browsers keep their own history.
3. Raise a budget only deliberately, with the reason in the commit message. A budget failure usually means an accidental duplication or an uncompressed payload, not a need for more room.
