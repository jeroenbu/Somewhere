# Solo formats

The solo controller creates one formats instance per game. Call `setup(settings)` on the setup screen. Direct illustrated practice also works without that screen. It offers the same options inside the map panel until the player starts or submits the first guess.

Call `begin(target, actual, timeout, known)` after loading the scene. `known` is what the chosen map gives away: the world, a continent, a country or a region. The starting coordinate is copied. A false return from `submit(pin)` leaves the round in progress. A true return hands the final pin to the existing scoring and reveal flow. The timeout callback bypasses this gate and submits the current pin, or a missed result with zero kilometres and zero points. Call `finish(result)` once per reveal and `dispose()` on interruption. No guesses are sent to a service or stored by the formats module.

- **One guess** is the default.
- **Warmer or colder** compares each attempt with the previous one and reveals distances only after the round. The fourth guess counts. An exact match finishes early.
- **Zoom challenge** locks in a continent, a country and, when the starting area supplies one, a region before the final map submission. Stages that the chosen map gives away are skipped. A single province leaves only the pin. The region is typed. For France the question asks for the department and for Belgium, Italy and the Netherlands for the province, following the country the player chose so that it never reveals the right one. Its catalogue name and its names in the four interface languages all count, whatever the case, punctuation, diacritics or city label. After submission, the player sees each choice alongside the correct answer. The count of correct stages is separate from the distance score.
- **Timer** runs per round from an absolute deadline. Off by default. A clock ticks once a second and pulses red with increasing intensity in the last ten seconds. Reduced motion keeps the colour change without the pulse. At zero, a mechanical alarm sounds and the map shows the surroundings of the start, including any guess. The speaker button silences both the ticking and the alarm.
- **Distance budget** is a target for the entire game. Only final distances count. A missed round fails the budget without adding a fictional distance. Going over budget shows the excess and allows the remaining rounds to be played.
- **Game summary** lists locations, distances, hint counts, scores including movement costs, and format feedback. Expand it after the last round.

Run `node --test tests/unit/formats.test.mjs` and `node tests/browser/formats.smoke.mjs` for focused checks. The browser test uses a local fixture and a simulated clock.
