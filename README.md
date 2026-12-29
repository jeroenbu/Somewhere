# Somewhere

Look around a street or study a historical photograph. Where are you? When was the picture taken? Somewhere runs locally in your browser. Play on your own or with friends around the world.

## Try it without a Google account

Install [Node.js](https://nodejs.org/) 24 or 26 and Git. Run these commands in a terminal.

```sh
git clone https://github.com/jeroenbu/Somewhere.git
cd Somewhere
npm ci
npm run dev
```

Open [Somewhere on your computer](http://127.0.0.1:5173/). The game starts in Dutch. Use the language selector on the main menu to switch to English, German or French. These instructions use the English labels.

Select **Practice round** to make your first guess. The illustrated round, photo archive, personal atlas and group photo games all work without a Google key.

## Ways to play

- **Where am I?** Choose a region or a themed journey in Street View. Play one, three or five rounds without repeating a starting area. Walk around freely, turn and zoom from one spot or study a single fixed view.
- **When am I?** Guess the year a historical photograph was taken, arrange five photographs in chronological order or compare two images of the same place.
- **Where and when?** Mark a location and enter a year. After you confirm, you see how far off you were in kilometres and in years.
- **Place of the day** gives everyone running the same version the same photograph. The picture changes at midnight UTC. After the last photo in the archive, the cycle starts again.
- **Play together** connects local installations via WebRTC. Cooperate or compete, discuss clues in the group chat and switch between photos, years and optional Street View rounds. Learn [how to invite players](./docs/groep.md) and [how short codes work](./docs/koppelen.md).
- **My atlas** stores your rounds and notes in this browser, separately for each web address and port. Mark favourites and places you want to visit, export your data as JSON or clear your atlas.

## Guessing a location

Click the map and select **Confirm my guess**. In the practice round and Street View, open **How sure are you?** before confirming to choose a radius around your guess and note what caught your eye. In Street View you can also guess the country, or the province on the Netherlands map. After the round, you can read about features of the area. Some may be outside the chosen panorama.

The game measures straight-line distance from the starting panorama, even if you have walked further down the street. After several rounds, you see the total distance. The optional guess for the year of the starting image does not affect this score. The atlas marks the selected starting area, which may differ slightly from the actual panorama location.

## Setting up Street View

Follow the [Google setup guide](./docs/google-setup.md). Street View requires a restricted browser key and active billing. All players on the same server share a [local daily limit](./docs/google-setup.md#daily-limit). Failed starts count towards the limit. The counter cannot cap your Google bill.

## How it works

- [main.ts](./main.ts) connects the controls to Street View and the practice map.
- [locations.ts](./locations.ts) defines the starting areas for each map. [game.ts](./game.ts) draws locations and calculates distances.
- [vite.config.mjs](./vite.config.mjs) exposes the daily counter from [quota.mjs](./quota.mjs) on the local server. The static build includes every mode except Street View.

## Development and testing

- `npm run demo` starts the game without Street View, even if a local key is configured. Vite tries port 5174 first and moves to the next available port if needed. Open the address shown next to **Local** in the terminal. Each port has its own atlas.
- `npm test` checks distances, locations, random selection, years, the daily challenge, the daily limit and group play.
- `npm run build` checks TypeScript and builds the site.
- `node smoke.mjs` starts a temporary server and tests the controls at desktop and phone sizes in Microsoft Edge. The tests simulate Google services and the daily counter responses when starting rounds.
- `npm run smoke` runs the full browser test suite, including the time game, atlas, chat, short codes and group rounds over WebRTC.

## Sources

Each historical photo’s credits, source and usage rights appear when the game reveals the answer. Read about [the image archive](./docs/tijd.md) or look up individual images in the [catalogue](./history/archive.ts).

The practice map uses public domain country boundaries from [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) at a scale of 1:110 million, distributed via [world-atlas](https://github.com/topojson/world-atlas) under the [ISC licence](https://github.com/topojson/world-atlas/blob/master/LICENSE).

The coastal illustration [coast.svg](./coast.svg) has been in this repository since the first version of the game. No separate source or licence is recorded for it. Check the rights before reusing it outside this project.
