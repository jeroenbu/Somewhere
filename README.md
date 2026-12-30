# Somewhere

Explore a street, look for clues and mark your guess on the map. Somewhere shows how far you were from the starting point. Play solo or with friends around the world, each running the game locally.

See the [architecture and hosting notes](./docs/architecture.md) before publishing a copy. The static build supports practice. Keep the local development server private.

## Try it without a Google account

Install [Node.js](https://nodejs.org/) 24 or 26 and Git. Run these commands in a terminal.

```sh
git clone https://github.com/jeroenbu/Somewhere.git
cd Somewhere
npm ci
npm run dev
```

Open [Somewhere on your computer](http://127.0.0.1:5173/). The game starts in Dutch. Use the language selector in the header to switch to English, German or French, even mid-round. Use the monitor, sun or moon in the header to follow your device theme or choose light or dark. Your pin, hints, notes and group connection stay in place. Google’s map controls and labels keep the language used when Maps first loaded until you reload or leave the game. These instructions use the English labels.

While `npm run dev` or `npm run demo` runs, the server fetches `origin/main` at most once an hour. The main menu tells you when your checkout is missing commits. Stop the server, run `git pull` and `npm ci`, then start it again. Nothing updates automatically, and without Git or a network connection the menu shows no notice. The static build never checks.

Select **Practice round** to make your first guess. You can practise alone or with friends using the coastal illustration and save your guesses in **My atlas**. For live panoramas, follow the [Street View setup instructions](#setting-up-street-view).

## Ways to play

- **Where am I?** Choose an area or a theme in Street View. Choose one, three or five rounds. Small areas can recur, preferably at a spot away from recent starts. Walk around freely, turn and zoom from one spot or study a single fixed view.
- **Game mode** adds [warmer or colder, the zoom challenge, a timer and a distance budget](./docs/formats.md). The defaults keep the original untimed, single-guess game. The last result includes a round-by-round summary.
- **Challenges** lets you select one to five World areas and share a code. [Compare results](./docs/challenges.md) at different times, including results for the same UTC daily challenge.
- **Settings** includes preferred rounds, movement and map size. [Back up or restore personal data](./docs/settings.md) in this browser.
- **Country Streak** asks for the starting country in consecutive World rounds. Choose a difficulty, then click a country on the zoomable map or use the list. Check the selected name before confirming. A miss ends the streak. Your best streak stays in this browser. Each start uses one Street View reservation. The game checks the returned panorama against local boundaries before showing it. Walking and jumping are free in this mode and there are no hints or distance scores.
- **Place of the day** uses the same World search coordinates for everyone on the same game version. They change at midnight UTC. The search ignores local history and uses the same fallback sequence if imagery is missing. Google may return different panoramas. Starting consumes one Street View reservation.
- **Play together** connects local installations via WebRTC. Cooperate, test shared search circles in **Bullseye**, play in teams or compete individually. Try a guided round, take turns exploring or watch as a spectator. Discuss clues in the group chat and explore the same Street View panorama. Learn [how to invite players](./docs/groep.md) and [how short codes work](./docs/koppelen.md).
- **Scoreboard** lists every Street View game played in this browser with its score, date and settings. Sort by date or score and filter by game. Open a game to see its rounds: a description of each place, an approximate position and a link that opens the scene in Google Maps.
- **My atlas** stores your rounds and notes in this browser, separately for each web address and port. Mark favourites and places you want to visit, export your data as JSON or clear your atlas. Clearing the atlas also empties the scoreboard and retains recent starts. Use **Clear start history** separately to reset location selection without deleting notes or visits.

## Guessing a location

**Help me look** offers one optional hint at a time. Start with visual clues. World rounds can then reveal the hemisphere, continent, country and a rough search radius around another nearby city when available. Regional maps skip known information. Each player controls their own hints. Hints use local starting area data, require no additional API requests and leave distance scores unchanged.

Click the map and select **Confirm my guess**.

**Walk freely** deducts one point from your accuracy score each time you move to another panorama. Walking back counts too. Turning, zooming and following another player are free. **Back to start location** restores the original panorama, view and zoom for free. It keeps previous deductions. The score stops at zero. The same personal scoring applies in daily and group Street View rounds. Group standings still use distance.

**Jump ahead** is the translucent button at the top of Street View. It looks for a panorama about 500 m away in the direction you are facing, for 10 points. Each attempt makes a Street View lookup. The distance is approximate and the destination can be on another road. Only a successful jump costs points. It replaces the usual one-point step charge.

The game measures straight-line distance from the starting panorama, even if you have walked further down the street. After each guess in solo play, a card over Street View counts up your points and distance, shows the place and adds the round to your total. After the last round, the map shows every guess with a line to the right place, and the card lists all rounds. Select a round to zoom in on it, or **All rounds on the map** to go back. Close the card with **×** or Escape to look around. It stands still when your system asks for reduced motion. After several rounds, you see the total distance. The atlas and scoreboard keep the ID of that panorama and a point near it that the game chose itself. The dot on the atlas map is therefore approximate, while the saved distance is exact.

## Hints and progress

Open **Meta guide** from the main menu to explore country clues and a short checklist of road markings, roadside posts, utility poles and camera-car clues. It works without a Google key and never affects hints or scores. The links to [Plonk It](https://www.plonkit.net/beginners-guide) and [GeoTips](https://geotips.net/) open external reference sites. The game does not send them the starting location.

The result and **My atlas** show your hint count and accuracy score separately. A perfect guess earns 1,000 points. On the World map a 250 km miss earns 500 and a 750 km miss earns 250. Maps up to the size of a continent ask for more precision in proportion to their size: within the Netherlands, half the points take a miss of about 17 km. A miss of up to 25 metres always earns the full score. The distance budget shrinks along with the map. See [the scoring formula](./src/game/game.ts). Each round keeps the scale it was played on, so earlier scores stay the same. Group play keeps the distance totals and each player's hint count stays local.

**My progress** in the atlas compares your latest individual Street View rounds with the preceding group of the same size, up to five rounds each. It shows average points and average hints. Solo, daily and versus rounds contribute. Practice, cooperative guesses and older records without hint counts are excluded. Your map and difficulty choices can affect the comparison.

The **Scoreboard** adds up the accuracy scores of the rounds in one game. A round without a guess and a round left unplayed count as zero. **Best score first** compares the share of the maximum score, so games of different lengths and on different maps can stand side by side. A country streak counts countries and follows after the other games in that order. In cooperative group styles the shared guess counts. Rounds from before the scoreboard appear separately, without settings. Older group rounds have no panorama ID, so their link can lead to a nearby scene.

## Exploring and learning

In **Where am I?**, choose **My toughest countries** to focus on up to five countries where you scored lowest. Without suitable history the game draws from the full World catalogue.

Try themes such as volcanic regions, wine regions, architecture or world ports. In **My atlas**, explore the country map, recurring mix-ups, journal and visual quiz. Country borders and clues are approximate.

Hide the map to inspect the whole scene and open it again when ready to guess. During solo play press **M** to resize the map, **Escape** to shrink it, **H** for a hint and **R** to return after walking. Focus the map and use the arrow keys to move the pin in two-degree steps, or hold **Shift** for tenths of a degree. Press **Enter** to confirm. The remaining local allowance appears with the guess map.

The [installable practice app](./docs/pwa.md) supports offline practice from a static build. Live Street View stays local. The [data checks](./docs/data-quality.md) cover catalogue integrity and size budgets.

## Setting up Street View

Follow the [Google setup guide](./docs/google-setup.md). Street View requires a restricted browser key and active billing. All players on the same server share a [local daily limit](./docs/google-setup.md#daily-limit). Failed starts count towards the limit. The counter cannot cap your Google bill.

## Search and saved areas

In **Where am I?**, **Map** opens one window for every choice. Play the whole World, or walk down from a continent to a country and one of its regions. Each level offers the whole area first. Search finds continents, countries, regions and themes in any of the four languages. Select a star to keep a favourite at the top of the window. Hints and the zoom challenge skip what the choice already gives away.

The Netherlands covers the twelve provinces of the European Netherlands. Choose **Mixed** for all neighbourhoods. **Easy** favours built-up areas by requiring at least 1,500 surrounding addresses per square kilometre. **Hard** requires fewer than 500. Areas with missing density data appear only in **Mixed**. Density estimates the setting and cannot guarantee how easy a particular panorama will be.

Open **My areas** from the main menu to create, rename, edit or delete areas without starting a game. This also works without a Google key.

For a custom solo game, select **My areas** in the map window. Your saved areas are listed first, with **New area** below them. Search in one field for Dutch provinces, municipalities, official localities or neighbourhoods, and for countries, regions and selected places abroad. For example, combine Friesland, Antwerp province, Tuscany and Brittany. Search also accepts names such as Antwerpen, Toscane and Bretagne. Select a result to add it or a selected item to remove it. Check the type and country when names overlap.

Enter a name and select **Save**. Choose it later under **My areas** in the map window, where you can also mark it as a favourite, in the same browser at the same address and port. Editing and saving updates the selected area. Existing Dutch lists still work. Areas are local and separate from the atlas. Daily and group rounds use World.

For solo games and group hosts, Somewhere checks the returned panorama against the last 200 Street View starts on this browser and origin. Starts lie at least 500 metres apart, scaled down to 100 metres when the map is no larger than a village. The browser stores the panorama ID and the search point locally when play begins, including rounds you leave early. If storage is unavailable, the history lasts for the current page. Daily rounds use a shared draw, and group guests follow the host. A small area may have no fresh coverage left. The game then uses the spot it found farthest from your recent starts.

The count shows eligible starting areas after difficulty filtering. Even one starting area can support multiple rounds. The game tries unused areas first and can revisit a neighbourhood at a different spot. Overlapping selections count shared anchors once. The draw favours fresh areas and rotates between selections. Each start is checked against simplified boundaries. The map initially fits the selected areas. The game tries up to three search points per reservation, or six when a chosen area only turns up familiar spots, and reports missing coverage if none succeeds. Walking can take you outside the starting area.

Dutch localities use [Kadaster BAG via PDOK](https://api.pdok.nl/kadaster/bag/ogc/v2/collections/woonplaats?f=html&lang=nl). The snapshot contains 2,503 designated localities. It uses neighbourhood anchors inside each locality and supplies an interior point where none exists. The locality and neighbourhood boundaries can differ.

Outside the Netherlands, the catalogue includes 1,819 subdivisions in 57 countries with a World anchor or a mapped road segment. It uses [Natural Earth Admin 1](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/) version 5.1.2 (public domain). Regions that share a name within a country are told apart by a city label or their catalogue name. Counts indicate search candidates and cannot guarantee Street View coverage. Individual places marked **3 km** use a zone around the catalogue point clipped to the subdivision. These zones approximate the surroundings of a place. Abroad, **Easy** uses city anchors and **Hard** uses roads far from settlements. A chosen country or region without any falls back to the closest match: towns and nearby roads first, then whatever else it has. In a saved area this applies to each country or region abroad separately, so all of those stay in play. Dutch municipalities, localities and neighbourhoods and individual places abroad keep to the level. Choose **Mixed** for the widest selection.

Regional games can sample a random point along 576,842 road segments across all 58 countries in the catalogue. The search index includes counts by difficulty. The browser loads foreign road files on demand when starting play and keeps the three most recently requested country packs in a cache. In the Netherlands these segments supplement the neighbourhood data. Elsewhere they supplement regional and country selections on Mixed and Hard, and on Easy where a selection has no city. Hard excludes segments within 10 km of a catalogued settlement, measured at the midpoint. The geometry comes from [Natural Earth roads](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/roads/) 5.1.2 and is generalised. The game checks the actual starting panorama against the selection.

The local Dutch catalogue uses [CBS Wijken en Buurten 2024](https://api.pdok.nl/cbs/wijken-en-buurten-2024/ogc/v1/api) and [Kadaster BRK Bestuurlijke Gebieden](https://api.pdok.nl/kadaster/brk-bestuurlijke-gebieden/ogc/v1/api) via PDOK, both under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [generator](./scripts/build-netherlands.mjs) joins municipality codes, omits water and zero-hectare records, derives interior coordinates and simplifies the boundaries to within a few metres. Run `node scripts/build-netherlands.mjs` to refresh both files. The Kadaster endpoint can change over time. Downloading the source geometry takes substantially more data than playing. The area editor uses a compact search index. Starting a game loads boundaries for that selection. After rebuilding either the Dutch or World catalogue, run [`node scripts/build-areas.mjs`](./scripts/build-areas.mjs) to refresh the locality and region files. The region file references World anchors by index. Then run [`node scripts/build-roads.mjs`](./scripts/build-roads.mjs) to refresh the road segments and write the counts back to the regional index. Finally run [`node scripts/build-index.mjs`](./scripts/build-index.mjs). Commit the [country files](./data/roads), [region data](./data/regions.bin) and [search index](./data/area-index.bin) together. Use `node scripts/build-areas.mjs --regions-only` to skip refreshing BAG data before rebuilding roads.

## World selection

World starts in **Mixed** mode, alternating between cities, smaller settlements, outskirts and roads. **Easy** uses cities and **Hard** uses roads farther from settlements. These are estimates based on the nearest catalogued place. A road may run through a village or a suburb. Themes keep their curated lists. Continents use World places. They share a local history across movement settings and exclude the last start on the selected map. They favour places outside the ten most recent distinct starts on that map, using the least recent places when options run low. The first draw can use existing atlas entries. Starting a round counts even if you leave before submitting a guess.

Each round favours continents absent from the last four starts, then chooses a setting, a country and a random area. This gives countries with fewer mapped roads a chance. Your browser stores the IDs of the last 200 World areas you played, separately from the atlas. The draw skips these areas and aims to stay at least 20 km from the last 25. With storage blocked, history lasts until the page reloads. Failed searches and unplayed rounds do not enter history.

The game varies the search coordinates within each area. World, daily and group road rounds sample a rural road segment within 2.5 km of the chosen anchor when available. They fall back to the original search near that anchor when no segment qualifies. This keeps the reference town and distance hints consistent for all players. Street View coverage varies, so a nearby outdoor panorama may differ from the expected setting or lie across a border. The country question refers to the selected area. When no imagery is found, the game tries up to two other areas within the same reservation. A group uses the host’s selection and every player remembers the shared start locally.

The bundled [catalogue](./data/world.json) is generated from Natural Earth’s public-domain [populated places](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/), [roads](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/roads/) and country boundaries. Run `node scripts/build-world.mjs` to rebuild it from version 5.1.2. The [generator](./scripts/build-world.mjs) selects countries with likely coverage and uses distance to settlements as a proxy for the setting. Append the new catalogue version and digest in [version.ts](./src/game/version.ts) when the catalogue changes. The release test reports the new digest.

## Repository layout

| Directory | Contents |
| --- | --- |
| [src](./src) | Browser entry points, screens, styles and Street View integration |
| [src/game](./src/game) | Game rules, location selection and catalogues |
| [src/group](./src/group) | Multiplayer, WebRTC and chat |
| [src/i18n](./src/i18n) | Language switching and translations |
| [data](./data) | Geographic data and the historical archive |
| [public](./public) | Static artwork |
| [server](./server) | Daily quota and optional pairing service |
| [scripts](./scripts) | Data generators and Google setup |
| [tests](./tests) | Unit tests and browser tests with simulated Google services |
| [docs](./docs) | Setup, multiplayer and data source notes |

Run commands from the repository root. Keep local settings in `.env.local` and runtime data in `.somewhere/`.

## How it works

- [main.ts](./src/main.ts) connects the controls to Street View and the practice map.
- [locations.ts](./src/game/locations.ts) defines the starting areas for each map. [game.ts](./src/game/game.ts) draws locations and calculates distances.
- [vite.config.mjs](./vite.config.mjs) exposes the daily counter from [quota.mjs](./server/quota.mjs) on the local server. The static build supports solo and group practice, chat and the atlas. Street View and Place of the day require the local development server and a Google key.

## Development and testing

- `npm run demo` starts the game without Street View, even if a local key is configured. Vite tries port 5174 first and moves to the next available port if needed. Open the address shown next to **Local** in the terminal. Each port has its own atlas.
- `npm test` checks distances, locations, random selection, the daily challenge, the daily limit and group play.
- `npm run build` checks TypeScript and builds the site.
- `node tests/browser/smoke.mjs` starts a temporary server and tests the controls at desktop and phone sizes in a headless browser. Run `npx playwright-core install chromium-headless-shell` once, and again after a Playwright update, to test without any windows. Otherwise the tests use Microsoft Edge, whose hidden test pages can appear in Alt+Tab on Windows. The tests simulate Google services and the daily counter responses when starting rounds.
- `npm run smoke` runs the full browser test suite, including the daily location, atlas, chat, short codes and group rounds over WebRTC.

## Licence

The code, the documentation and the coastal illustration [coast.svg](./public/coast.svg) are available under the [MIT licence](./LICENSE). It does not cover material from others:

- The Dutch neighbourhood and boundary data from CBS and Kadaster is under CC BY 4.0, so credit them when you reuse it. The other geographic data follows the terms of its source. See [Search and saved areas](#search-and-saved-areas), [World selection](#world-selection) and [Sources](#sources).
- The historical images in [data/history](./data/history) have their own rights, listed for each image in the [catalogue](./data/history/archive.ts).
- Google Maps and Street View fall under Google's own terms.

## Sources

The practice map uses public domain country boundaries from [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) at a scale of 1:110 million, distributed via [world-atlas](https://github.com/topojson/world-atlas) under the [ISC licence](https://github.com/topojson/world-atlas/blob/master/LICENSE).

The coastal illustration [coast.svg](./public/coast.svg) is an original drawing made for this project.
