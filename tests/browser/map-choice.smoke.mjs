import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({
  mode: "demo", cacheDir: "node_modules/.vite-map-choice", server: { port: 0, strictPort: false, hmr: false },
  define: { "import.meta.env.VITE_GOOGLE_MAPS_KEY": JSON.stringify("test") },
  resolve: { alias: { "@googlemaps/js-api-loader": fileURLToPath(new URL("./maps.mock.mjs", import.meta.url)) } },
});
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  for (const viewport of [{ width: 1366, height: 800 }, { width: 360, height: 740 }]) {
    const context = await browser.newContext({ viewport });
    context.setDefaultTimeout(8000);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => {
      const target = route.request().url();
      if (target === url + "api/quota") return route.fulfill({ json: { allowed: true, remaining: 5, limit: 6 } });
      return target.startsWith(url) ? route.continue() : route.abort();
    });
    const pick = key => page.click(`.map-choice .pick[data-key="${key}"]`);
    const star = key => page.click(`.map-choice [data-star="${key}"]`);
    const closed = () => page.waitForSelector(".map-choice[open]", { state: "detached" });
    const headings = () => page.locator(".map-choice h3").allInnerTexts();
    const value = () => page.inputValue("#region").catch(() => page.locator("#region").evaluate(button => button.value));
    const row = key => page.locator(`.map-choice .pick[data-key="${key}"]`);

    await page.goto(url + "#waar");
    assert.equal(await page.innerText("#region"), "Wereld");
    await page.click("#region");
    assert.deepEqual((await headings()).map(text => text.toLowerCase()), ["gebied", "thema", "van jezelf"]);

    // Marking a favourite must not move the rows under the pointer.
    const before = await row("K:Europe").boundingBox();
    await star("Wijnstreken");
    assert.deepEqual(await row("K:Europe").boundingBox(), before);

    // Continent, country, region. No extra fields appear below the form.
    await pick("K:Europe");
    assert.equal(await page.innerText("#map-choice-title"), "Europa");
    await pick("C:IT");
    await page.waitForSelector('.map-choice .pick[data-key="R:IT:Toscana"]');
    assert.equal(await row("R:IT:Toscana").innerText(), "Toscane");
    await star("R:IT:Toscana");
    await page.locator(".map-choice .crumb").last().click();
    await pick("C:NL");
    assert.equal(await page.locator(".map-choice .pick").count(), 13);
    await star("P:Friesland");
    await pick("C:NL");
    await closed();
    assert.equal(await page.innerText("#region"), "Nederland");
    assert.ok(await page.isHidden("#areas"));
    assert.ok(await page.isVisible("#difficulty"));
    assert.ok(await page.locator("#region").evaluate(button => button === document.activeElement));

    // Favourites come first, survive a reload and choose in one click.
    await page.reload();
    await page.click("#region");
    assert.equal((await headings())[0].toLowerCase(), "favorieten");
    const favourites = page.locator(".map-choice ul").first().locator(".pick");
    assert.deepEqual(await favourites.allInnerTexts(), ["Wijnstreken", "Toscane · Italië", "Friesland · Nederland"]);
    await favourites.nth(1).click();
    await closed();
    assert.equal(await page.innerText("#region"), "Toscane · Italië");
    await page.selectOption("#language", "en");
    assert.equal(await page.innerText("#region"), "Tuscany · Italy");
    await page.selectOption("#language", "nl");

    // Search reaches every level in any language. Escape keeps the choice.
    await page.click("#region");
    await page.fill(".map-choice input", "tuscany");
    await row("R:IT:Toscana").waitFor();
    await page.fill(".map-choice input", "duitsland");
    await row("C:DE").waitFor();
    await page.fill(".map-choice input", "xyzzy");
    await page.getByText("Geen gebieden gevonden.").waitFor();
    await page.keyboard.press("Escape"); // Clears the search field first.
    await page.keyboard.press("Escape");
    await closed();
    assert.equal(await value(), "R:IT:Toscana");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

    // Saved lists are choices of their own. A removed one leaves the favourites.
    await page.evaluate(() => {
      localStorage.setItem("somewhere.areas.v1", JSON.stringify([{ id: "trip", name: "Reis", keys: ["P:Zeeland"] }]));
      localStorage.setItem("somewhere.favourites.v1", JSON.stringify(["L:gone", "K:toString", "C", "Oud thema", "L:trip"]));
    });
    await page.click("#region");
    assert.deepEqual(await favourites.allInnerTexts(), ["Reis"]);
    await pick("L:trip");
    await closed();
    assert.ok(await page.isHidden("#areas"));

    // A slow index keeps the window usable and names foreign regions once it arrives.
    await page.evaluate(() => localStorage.setItem("somewhere.favourites.v1", JSON.stringify(["NE:BEL-3480", "Wereld"])));
    let release;
    const held = new Promise(resolve => { release = resolve; });
    await page.route("**/data/area-index.bin*", async route => { await held; await route.continue(); });
    await page.reload();
    await page.click("#region");
    assert.deepEqual(await favourites.allInnerTexts(), ["Gebieden laden…", "Wereld"]);
    assert.ok(await favourites.first().isDisabled());
    // Erasing a search before the regions are in keeps the loading notice.
    await pick("K:Europe");
    await pick("C:IT");
    await page.fill(".map-choice input", "a");
    await page.fill(".map-choice input", "");
    assert.equal(await page.innerText(".map-choice .choices"), "Gebieden laden…");
    await page.locator(".map-choice .crumb").first().click();
    await page.focus('.map-choice .pick[data-key="K:Asia"]');
    release();
    await page.getByText("Antwerpen · België").waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.key), "K:Asia");
    // Selecting text past the edge keeps the window open. A click outside closes it.
    await page.fill(".map-choice input", "sicili");
    await row("R:IT:Sicily").waitFor();
    assert.match(await page.locator(".map-choice [role=status]").textContent(), /^Gevonden gebieden: \d+$/);
    const field = await page.locator(".map-choice input").boundingBox();
    await page.mouse.move(field.x + 20, field.y + 10);
    await page.mouse.down();
    await page.mouse.move(3, 3);
    await page.mouse.up();
    assert.ok(await page.isVisible(".map-choice"));
    await page.mouse.click(3, 3);
    await closed();

    // Every kind of choice starts a round inside the chosen area.
    const play = async (choice, keys, { level = "mixed", mode = "classic" } = {}) => {
      await page.goto("about:blank");
      await page.goto(url + "#waar");
      await page.click("#region");
      for (const key of keys) await pick(key);
      await closed();
      await page.selectOption("#rounds", "1");
      await page.selectOption("#difficulty select", level);
      await page.selectOption("#format-mode", mode);
      await page.evaluate(() => { window.useSearch = true; });
      await page.click("#play");
      await page.waitForSelector("#game:not([hidden])");
      const question = await page.locator(".format-round label span").allInnerTexts();
      const hints = [];
      while (await page.isEnabled("#hints button")) {
        await page.click("#hints button");
        hints.push(await page.innerText("#hints span"));
      }
      return { choice, hints, question, frame: await page.evaluate(() => window.calls.bounds), start: await page.evaluate(() => window.calls.searches.at(-1).location) };
    };
    const asia = await play("Asia", ["K:Asia"].concat("K:Asia"));
    assert.ok(asia.start.lng > 25 && !asia.hints.includes("Azië"), JSON.stringify(asia));
    const france = await play("France", ["K:Europe", "C:FR", "C:FR"]);
    assert.ok(france.start.lat > 41 && france.start.lat < 52 && !france.hints.includes("Frankrijk"), JSON.stringify(france));
    const list = await play("List", ["Mijn gebieden", "L:trip"]);
    assert.ok(list.start.lat > 51 && list.start.lat < 52 && !list.hints.includes("Zeeland"), JSON.stringify(list));
    const province = await play("Province", ["K:Europe", "C:NL", "P:Zeeland"]);
    assert.ok(province.start.lat > 51 && province.start.lat < 52 && !province.hints.includes("Zeeland"), JSON.stringify(province));
    // Zoom only asks what the map leaves open, down to nothing but the pin.
    for (const [keys, expected] of [
      [["Wereld"], ["Werelddeel"]], [["K:Asia", "K:Asia"], ["Land"]],
      [["K:Europe", "C:IT", "R:IT:Toscana"], ["Regio of provincie"]],
      [["K:Europe", "C:BE", "R:BE:Capital Region"], []],
      [["K:Europe", "C:NL", "P:Zeeland"], []], [["Mijn gebieden", "L:trip"], []],
    ]) assert.deepEqual((await play("Zoom", keys, { mode: "zoom" })).question, expected, keys.join());
    assert.match(await page.innerText(".format-round"), /Kies nu de exacte plek/);
    // The town of Schwerin drops out on Easy, but the area still spans two countries.
    await page.evaluate(key => localStorage.setItem("somewhere.areas.v1", JSON.stringify([
      { id: "trip", name: "Reis", keys: ["P:Zeeland", key] }])), await page.evaluate(async () => {
      const [{ cityKey }, { worldAreas }] = await Promise.all([import("/src/game/game.ts"), import("/src/game/locations.ts")]);
      return cityKey(worldAreas.find(area => area.title === "Schwerin" && area.kind === "town"));
    }));
    const mixed = await play("Zeeland and Schwerin", ["Mijn gebieden", "L:trip"], { level: "easy", mode: "zoom" });
    assert.deepEqual(mixed.question, ["Land"]);
    assert.ok(mixed.frame.east > 11, "the map shows only Zeeland");
    assert.ok(mixed.hints.includes("Nederland") && mixed.hints.includes("Zeeland"), JSON.stringify(mixed));
    // Iceland has no city and Smiltenes only roads. Easy still finds a start.
    const iceland = await play("Iceland", ["K:Europe", "C:IS", "C:IS"], { level: "easy" });
    assert.ok(iceland.start.lat > 63 && iceland.start.lng < -13, JSON.stringify(iceland));
    const latvia = await play("Smiltenes", ["K:Europe", "C:LV", "NE:LVA-5798"], { level: "easy" });
    assert.ok(latvia.start.lat > 57 && latvia.start.lat < 58, JSON.stringify(latvia));

    assert.deepEqual(errors, []);
    await context.close();
    console.log(`Map choice, favourites and search ${viewport.width} OK`);
  }
} finally {
  await browser.close();
  await server.close();
}
