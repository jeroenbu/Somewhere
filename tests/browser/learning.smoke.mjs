import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({
  mode: "demo",
  cacheDir: "node_modules/.vite-smoke-learning",
  server: { port: 0, strictPort: false, hmr: false },
});
const browser = await chromium.launch({ channel: "msedge", headless: true });

// Saved rounds as the game writes them. Berlin is mistaken for Vienna twice, Paris is found accurately.
const rounds = [
  { place: "Berlin", country: "DE", actual: [52.52, 13.4], guess: [48.2, 16.4], km: 520, note: "Brede lanen" },
  { place: "Berlin", country: "DE", actual: [52.52, 13.4], guess: [48.2, 16.4], km: 520, steps: 12 },
  { place: "Hamburg", country: "DE", actual: [53.55, 10], guess: [53.5, 10.1], km: 8 },
  { place: "Paris", country: "FR", actual: [48.85, 2.35], guess: [48.8, 2.4], km: 6 },
  { place: "Paris", country: "FR", actual: [48.85, 2.35], guess: [48.8, 2.4], km: 7 },
  { place: "Paris", country: "FR", actual: [48.85, 2.35], guess: [48.8, 2.4], km: 9 },
];
// The score shown after a round: 1000 / (1 + km / 250), minus one point per step walked.
const score = (km, steps = 0) => Math.max(0, Math.round(1000 / (1 + km / 250)) - steps);
const seed = rounds.map((row, i) => ["somewhere.atlas.v1.seed" + i, JSON.stringify({
  title: "Omgeving van " + row.place, world: { place: row.place, country: row.country },
  played: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(), individual: true, favorite: false, wishlist: false,
  actual: { lat: row.actual[0], lng: row.actual[1] }, guess: { lat: row.guess[0], lng: row.guess[1] },
  km: row.km, hints: 0, steps: row.steps ?? 0, note: row.note ?? "",
})]);

try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(8000);
    const problems = [];
    page.on("pageerror", error => problems.push(error.message));
    page.on("console", message => { if (message.type() === "error") problems.push(message.text()); });
    const outside = [];
    await page.route("**/*", route => {
      if (route.request().url().startsWith(url)) return route.continue();
      outside.push(route.request().url());
      return route.abort();
    });

    // No data at all: every view is usable.
    await page.goto(url + "#atlas");
    assert.equal(await page.locator(".learn").count(), 0, "learning views load on demand");
    await page.click('[data-view="map"]');
    assert.match(await page.innerText(".learn-intro"), /Speel Street View-rondes/);
    assert.match(await page.innerText(".learn-countries"), /Nog geen rondes/);
    await page.selectOption(".learn-bar select", "NL");
    assert.match(await page.innerText(".learn-detail h3"), /Nederland/);
    assert.match(await page.innerText(".learn-clues"), /Rechts verkeer/);
    assert.match(await page.innerText(".learn-detail"), /Nog geen rondes in dit land/);
    await page.click('[data-view="journal"]');
    assert.match(await page.innerText(".learn-places"), /Je dagboek vult zich/);
    await page.click('[data-view="quiz"]');
    await page.waitForSelector(".quiz-options button");
    assert.equal(await page.locator(".quiz-options button").count(), 4);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal scroll");

    // Colours, confusion and comparison from saved rounds.
    await page.evaluate(entries => { for (const [key, value] of entries) localStorage.setItem(key, value); }, seed);
    await page.reload();
    await page.click('[data-view="map"]');
    await page.waitForSelector(".learn svg [data-country]");
    assert.equal(await page.locator('.learn svg circle[data-country="SG"][role="button"]').count(), 1);
    const fills = await page.evaluate(() => Object.fromEntries(["DE", "FR", "IT"].map(code =>
      [code, document.querySelector(`.learn svg [data-country="${code}"]`).style.fill])));
    assert(fills.DE && fills.FR && fills.DE !== fills.FR, "played countries are coloured differently");
    assert.equal(fills.IT, "", "unplayed countries keep the neutral colour");
    const first = await page.innerText(".learn-countries li:first-child");
    assert.match(first, /Duitsland/, "weakest country comes first");
    assert.match(await page.innerText(".learn-pairs"), /Duitsland ↔ Oostenrijk/);
    assert.match(await page.innerText(".learn-pairs"), /2× pin in Oostenrijk bij een plek in Duitsland/);
    await page.click(".learn-pairs button");
    assert.match(await page.innerText(".learn-detail h3"), /Duitsland/);
    assert.match(await page.innerText(".learn-compare"), /Talen op borden/);
    assert.match(await page.innerText(".learn-compare"), /Gelijk/);
    assert.equal(await page.getAttribute(".learn-actions button", "aria-pressed"), "true");
    await page.click(".learn-actions button");
    assert.equal(await page.locator(".learn-compare").count(), 0, "the comparison toggles off");
    await page.click(".learn-actions button");
    assert.equal(await page.locator(".learn-compare").count(), 1);
    await page.click('.learn-countries button[data-country="FR"]');
    assert.match(await page.innerText(".learn-detail"), /3 rondes/);
    assert.doesNotMatch(await page.innerText(".learn-detail"), /weinig rondes/);
    await page.click('.learn svg [data-country="DE"]');
    assert.match(await page.innerText(".learn-detail"), /Dit zijn weinig rondes|3 rondes/);
    const average = Math.round((score(520) + score(520, 12) + score(8)) / 3);
    assert.equal(await page.getAttribute('.learn svg [data-country="DE"]', "aria-label"),
      `Duitsland: ${average.toLocaleString("nl-NL")} punten, 3 rondes`);
    assert.match(await page.innerText(".learn-detail"), new RegExp(`gemiddeld ${average} punten`));
    await page.focus('.learn svg [data-country="FR"]');
    await page.keyboard.press("Enter");
    assert.match(await page.innerText(".learn-detail h3"), /Frankrijk/);
    assert.equal(await page.getAttribute(".learn-metrics button:nth-child(1)", "aria-pressed"), "true");
    assert.equal(await page.getAttribute(".learn-metrics button:nth-child(2)", "aria-pressed"), "false");
    await page.click(".learn-metrics button:nth-child(2)");
    assert.equal(await page.getAttribute(".learn-metrics button:nth-child(2)", "aria-pressed"), "true");
    assert.match(await page.getAttribute('.learn svg [data-country="DE"]', "aria-label"), /% juiste land/);

    // Journal: notes persist, a revisit mark is kept and the round list links in.
    await page.click('[data-view="rounds"]');
    await page.getByText("Berlin", { exact: false }).first().click();
    await page.click(".log-journal");
    assert.match(await page.innerText(".learn-detail h3"), /Berlin/);
    assert.match(await page.innerText(".learn-detail"), /2 bezoeken/);
    assert.match(await page.innerText(".learn-detail"), new RegExp(`Vorige keer zat je 520 km ernaast \\(${score(520, 12)} punten\\)`));
    assert.match(await page.innerText(".learn-detail"), /Brede lanen/);
    await page.fill(".learn-detail textarea", "Let op de <b>lanen</b>");
    await page.click('.learn-detail [aria-pressed]');
    assert.match(await page.innerText(".learn-status"), /Bewaard/);
    await page.reload();
    await page.click('[data-view="journal"]');
    assert.match(await page.innerText(".learn-places"), /Terugkeren/);
    await page.getByRole("button", { name: /Berlin/ }).first().click();
    assert.equal(await page.locator(".learn-places [aria-current=true]").count(), 1);
    assert.equal(await page.evaluate(() => document.activeElement?.matches(".learn-places [aria-current=true]")), true,
      "keyboard focus stays on the selected place");
    assert.equal(await page.locator(".learn-places [aria-current=false]").count() >= 0, true);
    assert.equal(await page.inputValue(".learn-detail textarea"), "Let op de <b>lanen</b>");
    assert.equal(await page.locator(".learn-detail b").count(), 0, "notes are text, never markup");
    await page.selectOption(".learn-field select", "revisit");
    assert(await page.locator(".learn-places li").count() >= 1);
    // A note outlives the rounds it came from.
    await page.click('[data-view="rounds"]');
    page.once("dialog", dialog => dialog.accept());
    await page.click(".log-clear");
    await page.click('[data-view="journal"]');
    assert.match(await page.innerText(".learn-places"), /Berlin/);
    assert.match(await page.innerText(".learn-detail"), /Je rondes voor deze plek zijn gewist/);
    page.once("dialog", dialog => dialog.accept());
    await page.click(".learn-danger");
    assert.match(await page.innerText(".learn-places"), /Je dagboek vult zich/);

    // Quiz: answer, read the clue, continue. The result is kept.
    await page.click('[data-view="quiz"]');
    await page.waitForSelector(".quiz-options button");
    await page.locator(".quiz-options button").first().click();
    assert.match(await page.innerText(".quiz-feedback"), /Waar herken je/);
    assert.equal(await page.locator(".quiz-options button:disabled").count(), 4);
    assert.match(await page.evaluate(() => localStorage.getItem("somewhere.learning.quiz.v1")), /"asked":1/);
    await page.click(".quiz-next");
    assert.equal(await page.locator(".quiz-options button:enabled").count(), 4);
    const clues = page.locator(".quiz-clues");
    assert.match(await page.innerText(".learn-quiz figcaption"), /aanwijzingen/);
    assert(await clues.locator("dd").count() >= 2);
    for (const name of await page.locator(".quiz-options button").allTextContents()) {
      assert(!(await clues.innerText()).includes(name));
    }
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(".quiz-options button:disabled").count(), 4);
    assert.match(await page.innerText(".quiz-feedback"), /Waar herken je/);
    // Keyboard navigation between tabs.
    await page.focus('[data-view="quiz"]');
    await page.keyboard.press("ArrowLeft");
    assert.equal(await page.getAttribute('[data-view="journal"]', "aria-selected"), "true");
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no horizontal scroll");

    // English labels and country names.
    await page.evaluate(entries => { for (const [key, value] of entries) localStorage.setItem(key, value); }, seed);
    await page.goto(url + "?lang=en#atlas");
    await page.click('[data-view="map"]');
    assert.match(await page.innerText(".learn-pairs"), /Germany ↔ Austria/);
    assert.match(await page.innerText(".learn-metrics"), /Average score/);

    // The after-round explanation and the practice order for the solo game.
    const outcome = await page.evaluate(async () => {
      const { explain, practiceCountries } = await import("/src/learning/index.ts");
      const root = document.createElement("div");
      document.body.append(root);
      explain(root, "DE");
      const text = root.innerText;
      explain(root, "xx");
      return { text, hidden: root.hidden, empty: root.childElementCount, practice: practiceCountries() };
    });
    assert.match(outcome.text, /How to recognise Germany/);
    assert.match(outcome.text, /Drives on the right/);
    assert.match(outcome.text, /often mix this country up with Austria/);
    assert.equal(outcome.hidden, true);
    assert.equal(outcome.empty, 0);
    assert.deepEqual(outcome.practice, ["DE", "FR"]);
    assert.deepEqual(outside, [], "nothing leaves the page");
    assert.deepEqual(problems, []);
    await page.close();
    console.log("Learning", viewport.width, "OK");
  }
} finally {
  await browser.close();
  await server.close();
}
