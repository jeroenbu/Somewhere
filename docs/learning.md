# Learning from your rounds

The learning features turn saved rounds into practice. They live in [src/learning](../src/learning) and reach the player through the atlas tabs and the main menu’s Meta guide. Everything stays on the player's device and works without a Google key, an account or any saved round.

## What the player sees

| Where | What |
| --- | --- |
| Atlas, **Landenkaart** | World map coloured by country result, a list of countries (weakest first), the countries that are often mixed up, and per country the clues to look for. A selector offers every country the game can draw, also before the first round. |
| Atlas, **Dagboek** | Personal notes per place, a "come back here" mark, the visits and observations behind each place, and the clues of its country. |
| Atlas, **Quiz** | Shape, location and clue questions with four answers. Countries missed in rounds or in earlier quizzes come up more often. |
| Atlas, **Rondes** | The existing list. An individual round has an "Open in dagboek" button. |
| Main menu, **Meta guide** | Choose a country to study. `explain(root, country)` writes a short note with the country's clues, the player's history there and a comparison with the country it is mixed up with most. |
| Practice | `practiceCountries()` lists the weakest countries first, for the solo game to favour. |

The learning views load on first use. Without opening a tab, the atlas builds none of them.

## What counts, and how it is measured

- Only **individual Street View rounds** count (`individual: true`). The illustrated practice round says nothing about a country.
- The **country of a round** is the saved `world.country`. Rounds without it use the country that contains the starting point.
- **Score** is `points(km, steps)`, so each walked step costs a point. Hints cost nothing. The latest score of a place is what the player saw after the round, on the scale of the chosen map. Country averages use the World scale for every round. A round on a small map would otherwise make its country look harder than the rest.
- **Right country** is the share of rounds with a pin where the pin landed inside the starting country.
- **Few rounds**: under 3 rounds a country is drawn paler, labelled "weinig rondes" and described as a first impression.
- **Ranking** (weakest first, and `practiceCountries()`) shrinks the average towards 500 points with a weight of one round. One lucky or unlucky round does not outrank a long record. Ties go to the country played longest ago. `practiceCountries()` only lists countries present in the World catalogue.
- **Confused countries** need at least two rounds, in which the pin landed in the same other country and was at least 150 km off. A pin near a border that lands in the neighbour says more about the border than about confusion. Both directions of a pair are merged. The country missed more often is named first.
- **Revisit suggestions**: a place whose latest visit scored under 400 points, a place with a wishlist round, or a place the player marked.

Nothing here says why a round went wrong. The text says what happened ("2× pin in Oostenrijk bij een plek in Duitsland") and leaves conclusions to the player.

## Finding the country of a coordinate

The learning tabs and My toughest countries load the 1:50 million world-atlas dataset on demand. The production app can cache this versioned static file for repeat visits. If it is unavailable, the 1:110 million practice map still works. Only the fallback needs an approximate bounding box for Singapore.

[countries.ts](../src/learning/countries.ts) filters by bounding box and then checks country polygons. Numeric ISO codes are translated by `isoByNumeric`. Features without a code are skipped. When no polygon matches, the nearest catalogue place within 25 km can still identify a coastal pin.

On the 9,050 catalogue starts, 58 positions disagree with the fallback map and one (Nong Khai) with the detailed map. The tests require over 99.9% agreement with the detailed map. This measures catalogue coverage only. A pin close to a border can still count for the neighbouring country.

## Country clues

[clues.ts](../src/learning/clues.ts) stores structured facts instead of prose, and [view.ts](../src/learning/view.ts) turns them into text in the active language:

- driving side
- languages commonly written on signs (`Intl.DisplayNames` supplies the names)
- extra letters that appear in signs and place names
- non-Latin scripts
- the direction of the midday sun outside the tropics, only for countries where it holds
- a few short notes on regional exceptions, such as Belgium or Switzerland

The wording is deliberately cautious ("often", "usually", "may"), and every block ends with the reminder that one clue proves nothing. Add a country by adding an entry to `facts`. The tests check that all catalogue countries have clues, that language and script codes are valid, that driving sides match the known list and that the sun clue agrees with the latitude of the country's places. Add a note by adding a key to `Note` and a text to `noteTexts`, then a translation to [strings.ts](../src/learning/strings.ts).

Compare two countries with `compare(a, b)`. It reports which clues differ and which are the same, so a confusion can say "look at languages first", or admit that the stored clues cannot separate the pair (Germany and Austria, for example).

## Storage

| Key | Content |
| --- | --- |
| `somewhere.atlas.v1.*` | Rounds, written by the atlas. Read only. The learning code uses `world`, `actual`, `guess`, `km`, `hints`, `steps`, `note`, `wishlist`, `favorite`, `played` and `individual`. |
| `somewhere.learning.journal.v1` | `{ [placeKey]: { text, revisit, title, place?, country?, updated } }`. `placeKey` is `W:<ISO>:<place>` for World places and `T:<title>` for other rounds. Text is limited to 600 characters. |
| `somewhere.learning.quiz.v1` | `{ [ISO]: { asked, correct } }`. |

The key names and the 600-character limit live in [settings/keys.ts](../src/settings/keys.ts). The settings export and erase tools use the same keys.

Notes and quiz results are separate from rounds. "Wis atlas" removes rounds and leaves the journal, and the journal and quiz have their own erase buttons. Malformed rows are skipped, blocked or full storage shows a message instead of an error, and a missing store gives empty views.

## Language

[strings.ts](../src/learning/strings.ts) holds the Dutch source texts with English, German and French translations, keyed by the Dutch text. `lt()` in [text.ts](../src/learning/text.ts) looks there first and falls back to the shared dictionary, so existing words (such as "Land" and "Rondes") are not translated twice. [learning-strings.test.mjs](../tests/unit/learning-strings.test.mjs) checks placeholders, finds every text the code requests and fails on texts that are missing or unused. Country names come from `areaName()`. Views register with `localize()`, so a language change redraws them.

## Using it from other code

```ts
import { explain, practiceCountries } from "./learning/index.ts";

explain(box, "DE");        // ISO 3166-1 alpha-2. Any other value empties and hides `box`.
practiceCountries();       // ["IT", "JP", …], weakest first, [] without data
```

`explain` reads the rounds when it is called, so call it after `saveVisit` to include the round just played. [main.ts](../src/main.ts) loads the module on demand. The atlas opens the tabs through `openLearning(host, tab, focus)` in [panel.ts](../src/learning/panel.ts).

## Tests

- `npm test` runs [learning-analysis](../tests/unit/learning-analysis.test.mjs) (statistics, ranking, confusions, places, steps, scaling), [learning-data](../tests/unit/learning-data.test.mjs) (country lookup, clues, storage, quiz) and [learning-strings](../tests/unit/learning-strings.test.mjs).
- `node tests/browser/learning.smoke.mjs` drives the atlas tabs in Edge at 1366 and 390 px: empty and filled states, colours, confusion and comparison, journal notes, quiz, keyboard use, Dutch and English, and the exports. It blocks all requests outside the local server. `npm run smoke` does not include it yet.

## Limits

- The 1:110 million map ignores small islands and enclaves, so those fall back to the nearest catalogue place within 25 km.
- Clues cover the 58 catalogue countries. Other countries get names and a note that no clues exist yet.
- Silhouettes use the largest polygon for France, the United States and Norway, so overseas territories do not shrink the mainland.
- Statistics come from this browser only. They do not follow the player to another device.
