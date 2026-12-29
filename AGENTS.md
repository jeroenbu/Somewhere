# Working on Somewhere

Somewhere is a game about recognising places. Keep the path from observing a scene to making a guess short and the interface calm.

## Player experience

- Let players use the landscape, buildings and other visual clues. Offer progressively more specific hints only on request. Reveal the answer after submission.
- Use English for documentation, identifiers, comments, tests, commits and issue tracking. Keep Dutch as the default interface language and provide English, German and French. Keep player input and protocol identifiers independent of display language.
- Keep solo play available without an account, lobby or invitation.
- Keep the map and confirmation button accessible above Street View on small screens. Preserve attribution.
- Measure distance from the starting panorama even after the player moves.
- Use Street View for regular, daily and group rounds. Keep the solo and group illustrated practice round playable without a Google key. Keep personal notes and the atlas on the player's device.

## Code and checks

- Keep game rules in `src/game/game.ts` independent of Google Maps and the DOM. Store starting areas in `src/game/locations.ts`. Cover changes in `tests/unit/game.test.mjs`.
- Run automated tests without real Google requests unless the user explicitly requests them.
- Reserve a slot before each Street View round on each machine. Never start a panorama when the counter is unavailable or full. See `server/quota.mjs` and `tests/unit/quota.test.mjs`.
- After changing code, run `npm test` and `npm run build`. For control changes, also run `node tests/browser/smoke.mjs` for desktop and phone. Use `npm run smoke` for all browser checks.

See the [README](./README.md) for local setup, Google configuration and testing.

## Review checkpoints

- Request independent reviews at feature milestones and before merging a substantial batch into `main`. Group related commits into a single review.
- Cover gameplay and accessibility, privacy and security, maintainability and scale. Consider the boundary between local play and a future public site. Keep public deployment separate.
- Resolve findings or explicitly discuss the remaining risk with the user. Recheck significant fixes and run the relevant regression tests.

## Issues and merges

- Include a separate `Closes #number` for each resolved issue in the PR description or commit reaching `main`. Use `Refs #number` for partial work and explain what remains.
- After pushing or merging to `main`, verify the remote commit and issue states on GitHub. Close any missed resolved issue with a reference to the commit. Keep issues open while their changes are only on a feature branch.
