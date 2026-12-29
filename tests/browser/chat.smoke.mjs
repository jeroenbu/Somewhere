import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const server = await createServer({
  mode: "demo",
  cacheDir: "node_modules/.vite-smoke-chat",
  server: { port: 0, strictPort: false, hmr: false },
});
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  for (const viewport of [{ width: 1366, height: 768 }, { width: 320, height: 640 }]) {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(5000);
    await page.route("**/*", route =>
      route.request().url().startsWith(url) ? route.continue() : route.abort(),
    );
    await page.goto(url);
    const checks = await page.evaluate(async () => {
      await import("/src/group/group.css");
      const { chat, cleanMessage, playerName, playerColor } = await import("/src/group/chat.ts");
      document.body.innerHTML = '<div class="group-panel"><div id="g-chat"></div></div>';
      const view = chat(document.querySelector("#g-chat"), text => view.message(1, "Eén", text));
      view.notice("De ronde begint.");
      view.message(2, "<i>Twee</i>", "<b>Haven</b>");
      view.message(3, "", "   ");
      return [
        playerName(3, {}), playerName(2, "\u202e "), cleanMessage(5),
        cleanMessage("Een\n  stad"), cleanMessage("a".repeat(499) + "🙌").length,
        playerColor(1) !== playerColor(2),
      ];
    });
    assert.deepEqual(checks, ["Speler 3", "Speler 2", "", "Een stad", 499, true]);
    assert.equal(await page.innerText(".chat-unread"), "1 nieuw");
    await page.click("summary");
    await page.waitForSelector(".chat-unread:empty", { state: "attached" });
    assert.equal(await page.locator('[role="log"] > div').count(), 2);
    assert.equal(await page.locator('[role="log"] i, [role="log"] b').count(), 0);
    assert.match(await page.innerText('[role="log"]'), /<i>Twee<\/i> <b>Haven<\/b>/);
    await page.fill("input", "  ");
    assert(await page.isDisabled("button"));
    await page.fill("input", "Waar is de brug?");
    await page.press("input", "Enter");
    assert.equal(await page.inputValue("input"), "");
    assert.match(await page.innerText('[role="log"]'), /Eén Waar is de brug\?/);
    await page.fill("input", "x".repeat(500));
    await page.click("button");
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    await page.close();
    console.log("Chat", viewport.width, "OK");
  }
} finally {
  await browser.close();
  await server.close();
}
