# Somewhere

Explore a street, look for clues and mark your guess on the map. Somewhere shows how far you were from the starting point. Play solo or with friends around the world, each running the game locally.

## Try it without a Google account

Install [Node.js](https://nodejs.org/) 24 or 26 and Git. Run these commands in a terminal.

```sh
git clone https://github.com/jeroenbu/Somewhere.git
cd Somewhere
npm ci
npm run dev
```

Open [Somewhere on your computer](http://127.0.0.1:5173/). The game starts in Dutch. Use the language selector on the main menu to switch to English, German or French. These instructions use the English labels.

Select **Practice round** to make your first guess. You can practise alone or with friends using the coastal illustration and save your guesses in **My atlas**. For live panoramas, follow the [Street View setup instructions](#setting-up-street-view).

## Ways to play

- **Where am I?** Choose a region or a themed journey in Street View. Play one, three or five rounds without repeating a starting area. Walk around freely, turn and zoom from one spot or study a single fixed view.
- **Place of the day** uses the same World search coordinates for everyone on the same game version. They change at midnight UTC. The search ignores local history and uses the same fallback sequence if imagery is missing. Google may return different panoramas. Starting consumes one Street View reservation.
- **Play together** connects local installations via WebRTC. Cooperate or compete, discuss clues in the group chat and explore the same Street View panorama. Learn [how to invite players](./docs/groep.md) and [how short codes work](./docs/koppelen.md).
- **My atlas** stores your rounds and notes in this browser, separately for each web address and port. Mark favourites and places you want to visit, export your data as JSON or clear your atlas.

## Guessing a location

**Help me look** offers one optional hint at a time. Start with visual clues. World rounds can then reveal the hemisphere, continent, country and a rough search radius around another nearby city when available. Regional maps skip known information. Each player controls their own hints. Hints use local starting area data, require no additional API requests and leave distance scores unchanged.

Click the map and select **Confirm my guess**. In the practice round and Street View, open **How sure are you?** before confirming to choose a radius around your guess and note what caught your eye. In Street View you can also guess the country, or the province on the Netherlands map. After the round, you can read about features of the area. Some may be outside the chosen panorama.

The game measures straight-line distance from the starting panorama, even if you have walked further down the street. After several rounds, you see the total distance. The atlas marks the selected starting area, which may differ slightly from the actual panorama location.

## Setting up Street View

Follow the [Google setup guide](./docs/google-setup.md). Street View requires a restricted browser key and active billing. All players on the same server share a [local daily limit](./docs/google-setup.md#daily-limit). Failed starts count towards the limit. The counter cannot cap your Google bill.

## World selection

World starts in **Mixed** mode, alternating between cities, smaller settlements, outskirts and roads. **Easy** uses cities and **Hard** uses roads farther from settlements. These are estimates based on the nearest catalogued place. A road may run through a village or a suburb. Other regions and named journeys keep their curated lists.

Each round favours continents absent from the last four starts, then chooses a setting, a country and a random area. This gives countries with fewer mapped roads a chance. Your browser stores the IDs of the last 200 World areas you played, separately from the atlas. The draw skips these areas and aims to stay at least 20 km from the last 25. With storage blocked, history lasts until the page reloads. Failed searches and unplayed rounds do not enter history.

The game varies the search coordinates within each area. Street View coverage varies, so a nearby outdoor panorama may differ from the expected setting or lie across a border. The country question refers to the selected area. When no imagery is found, the game tries up to two other areas within the same reservation. A group uses the host’s selection and every player remembers the shared start locally.

The bundled [catalogue](./world.json) is generated from Natural Earth’s public-domain [populated places](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/), [roads](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/roads/) and country boundaries. Run `node build-world.mjs` to rebuild it from version 5.1.2. The [generator](./build-world.mjs) selects countries with likely coverage and uses distance to settlements as a proxy for the setting. Bump the history key in [world.ts](./world.ts) if the catalogue order changes.

## How it works

- [main.ts](./main.ts) connects the controls to Street View and the practice map.
- [locations.ts](./locations.ts) defines the starting areas for each map. [game.ts](./game.ts) draws locations and calculates distances.
- [vite.config.mjs](./vite.config.mjs) exposes the daily counter from [quota.mjs](./quota.mjs) on the local server. The static build supports solo and group practice, chat and the atlas. Street View and Place of the day require the local development server and a Google key.

## Development and testing

- `npm run demo` starts the game without Street View, even if a local key is configured. Vite tries port 5174 first and moves to the next available port if needed. Open the address shown next to **Local** in the terminal. Each port has its own atlas.
- `npm test` checks distances, locations, random selection, the daily challenge, the daily limit and group play.
- `npm run build` checks TypeScript and builds the site.
- `node smoke.mjs` starts a temporary server and tests the controls at desktop and phone sizes in Microsoft Edge. The tests simulate Google services and the daily counter responses when starting rounds.
- `npm run smoke` runs the full browser test suite, including the daily location, atlas, chat, short codes and group rounds over WebRTC.

## Sources

The practice map uses public domain country boundaries from [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) at a scale of 1:110 million, distributed via [world-atlas](https://github.com/topojson/world-atlas) under the [ISC licence](https://github.com/topojson/world-atlas/blob/master/LICENSE).

The coastal illustration [coast.svg](./coast.svg) has been in this repository since the first version of the game. No separate source or licence is recorded for it. Check the rights before reusing it outside this project.
