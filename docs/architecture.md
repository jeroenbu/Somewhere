# How Somewhere works

## Starting and scoring a round

[main.ts](../src/main.ts) handles the menu, solo rounds and the daily challenge. [streak.ts](../src/streak.ts) runs the country streak. [game.ts](../src/game/game.ts) owns the rules, scoring, distance checks and random selection. The daily challenge supplies a seeded generator and ignores personal history. World draws reuse an index of eligible places by difficulty, continent, setting and country.

[panorama.ts](../src/panorama.ts) reserves a slot through the local quota service before a Street View round. A failed or full counter blocks the start. One reservation allows up to three search attempts. The viewer handles movement, free return, authentication errors and cleanup. The initial panorama remains the scoring reference. A failed transition preserves completed solo rounds. Retrying requests a fresh reservation.

[solo-setup.ts](../src/solo-setup.ts) presents the available choices. [map-choice](../src/map-choice) lets players walk from world to region and star favourites. It describes every map as one string, documented in [choice.ts](../src/map-choice/choice.ts). [formats](../src/formats) owns intermediate answers, time limits, budgets and final breakdowns. [guess-map.ts](../src/guess-map.ts) gives the solo controller a common interface for an illustrated or Google map. The Street View viewer and multiplayer maps still rely on Google APIs.

[Challenges](./challenges.md) encode catalogue IDs. Each ID seeds a repeatable search. The daily challenge fixes its date at launch. Shared and daily games skip personal history to keep starts comparable. [My toughest countries](../src/game/journeys.ts) filters the eligible pool by local country performance. Its difficulty and the normal separation rule still apply.

## Data and storage

- [locations.ts](../src/game/locations.ts) loads World IDs from the bundled catalogue. [areas.ts](../src/areas.ts) searches Dutch metadata and a compressed index with precomputed city anchors. Playing loads Dutch neighbourhood boundaries, BAG locality boundaries or the international region file as needed. The game checks the returned panorama against the selection.
- A foreign road region represents many segments. The draw selects candidates before fetching country packs. The cache keeps the three most recently requested packs, enough for three candidate countries per round. A failed load can be retried. Active rounds can retain references beyond cache eviction.
- [lists.ts](../src/lists.ts) preserves unavailable areas and rejects stale edits. Web Locks serialise changes across tabs where supported. Without Web Locks two simultaneous saves can still race.
- Atlas visits, saved areas, favourite maps and recent starts live in separate browser storage entries per origin. Clearing start history also clears World and curated selection histories. Clearing visits leaves those histories intact. New World records store the place and country for translation at display time. Old records fall back to their saved title.
- The scoreboard has no storage of its own. Each Street View visit carries its game: an identifier, the round number and the settings, see `GameInfo` in [games.ts](../src/scores/games.ts). That file groups visits into games and derives every total. Rounds without a guess and streak rounds are visits without a distance, which the averages, country results and progress figures ignore. The journal does list a solo round without a guess as a visit. The description of a place comes from the bundled catalogue. Only a click on the link opens Google Maps.
- Follow the [README regeneration steps](../README.md) when refreshing the catalogue. Add a version to [version.ts](../src/game/version.ts) to keep older numeric IDs separate. Bump the group protocol in [connections.ts](../src/group/connections.ts) for incompatible wire changes. Both versions are checked during pairing.

[Settings](./settings.md) validates versioned backups and keeps a local recovery record during import. It excludes connection details and Google configuration. The [service worker](./pwa.md) runs only in the static build. Development and preview bind to loopback by default. Only development mode enables local environment loading and the quota middleware.

## Multiplayer trust

[connections.ts](../src/group/connections.ts) connects guests to the host over WebRTC. Manual codes or the optional [signalling service](../server/signaling.mjs) exchange connection details. [host.ts](../src/group/host.ts) owns readiness, voting, guesses and subscriptions. [group.ts](../src/group/group.ts) connects these rules to the interface and network. The host can see guesses and relayed views. Each guest keeps their own submitted pin for individual atlas results. The chat log resets on leaving. Use private invitations with trusted players.

The [local group measurement](./groep.md#local-webrtc-measurement) found one outgoing chat copy per guest. Keep the group size uncapped for now. A local test with eight players cannot establish a safe internet limit. Measure host bandwidth, latency and disconnects on separate networks before introducing one.

## Public hosting

Serve only the generated `dist` directory over HTTPS for public practice. Keep the source tree, local state, environment files and development server private. The static build excludes the local Maps key and the Vite quota middleware. Do not expose the optional signalling service by default. Share connection codes privately because they may contain network addresses.

Public Street View needs a separate deployment design. Browser keys are visible to visitors. Use a dedicated project and a [website- and API-restricted key](https://developers.google.com/maps/api-security-best-practices), provider quotas, usage monitoring and billing alerts. The [local counter](../server/quota.mjs) shares one daily allowance across visitors. Its request header does not authenticate a player. A production service should enforce per-user and global limits, reserve slots atomically across instances and reject starts during outages. Application reservations cannot cap direct requests to Google. Start with invited players and review actual usage before opening access.

## Checks and measurements

Run `npm test`, `npm run build` and `npm run smoke`. The Windows workflow runs these on pushes and pull requests. The release test builds in memory with a synthetic environment marker. Browser tests use the Playwright headless shell when installed and otherwise Edge, see [browser.mjs](../tests/browser/browser.mjs). They run with simulated Maps and quota responses. Dependabot proposes weekly npm and Actions updates.

Run `node tests/browser/menu.bench.mjs` for five fresh Edge contexts at 390 × 844 with touch and 4× CPU throttling. The optional argument points at another project root. With the local demo server, median time to the search field was 2,209 ms on cda79a8 and 1,746 ms with the index. Median time from entering Loenen to a visible match was 100 ms and 105 ms respectively. The sum of decoded fetch response sizes under `/data/` fell from 10,862,544 to 1,051,405 bytes. This excludes script imports and measures the compressed binary files before application decompression. Timings are indicative, with no physical phone or mobile network involved.
