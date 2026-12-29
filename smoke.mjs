import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  for (const [width, height] of [
    [1366, 768],
    [390, 844],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(4500);
    page.on("pageerror", (e) => console.log(e.message));
    await page.goto(process.env.SMOKE_URL ?? "http://127.0.0.1:5173/");
    await page.click("#play");
    // Simuleer een voorgrondlaag van Street View in de oefenronde.
    await page.addStyleTag({
      content: "#street::after { content: ''; position: absolute; inset: 0; z-index: 1000; }",
    });
    assert(await page.isDisabled("#guess"));
    await page.click("svg.atlas");
    await page.click("#guess");
    assert.match(await page.innerText("#answer"), /Texel.*km/);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.click("#guess");
    await page.waitForSelector("#play");
    console.log(width, "OK");
  }
} finally {
  await browser.close();
}
