# Challenges

Open `#uitdaging` and search the World catalogue by place, country name in the current language, or country code. Pick one to five distinct starting areas in play order. Remove an entry to change the selection. Copy the challenge code or the link, or play directly. The shared link uses `#waar?challenge=CODE` and omits the page query string. A recipient can also paste a bare code into the creator.

After the final guess of a challenge or the daily game, open the results comparison. Save your result code and send it manually. Paste another player's code to compare distances. To compare later, open the creator and paste both saved result codes. The page does not store them. The smallest sum of round distances wins, with each distance rounded to the nearest metre. Steps, hints and points do not affect this comparison.

## Format and limitations

- `C1-<catalogue version>-<id>-…-<check>` encodes ordered World IDs in base 36. A changed catalogue version invalidates old challenges.
- `R1.<game>.<metres>.<metres>…-<check>` carries one integer per round. The game identifier is the complete challenge code or `daily:YYYY-MM-DD` for one daily round. Only results for the same identifier can be compared.
- Both formats include a transcription check. They are readable and editable. Anyone inspecting a challenge can recover its starting areas. Results are self-reported and cannot prove that the same imagery was available to both players.
- Codes contain no names, notes, guesses, device identifiers or account information. Sharing the link reveals the site address and the chosen areas. Creating and comparing codes requires no network service. Playing requires the usual Street View access and quota.

Run `node --test tests/unit/challenges.test.mjs` for the protocol and `node tests/browser/challenges.smoke.mjs` for the local controls on phone and desktop.
