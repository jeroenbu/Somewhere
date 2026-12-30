import assert from "node:assert/strict";
import { launch } from "./browser.mjs";
import { createServer } from "vite";

// Every visible text in both themes must stay readable against what is
// actually painted behind it, including translucent layers.
const server = await createServer({ mode: "demo", cacheDir: "node_modules/.vite-contrast",
  server: { port: 0, strictPort: false, hmr: false } });
const browser = await launch();

// Answer until one is wrong, so the right and the wrong option both show their colours.
async function answerWrong(page) {
  for (let i = 0; i < 30; i++) {
    await page.locator(".quiz-options button").first().click();
    if (await page.locator(".quiz-options .wrong").count()) return;
    await page.click(".quiz-next");
  }
  assert.fail("Every quiz answer was right");
}

const views = [
  ["menu", "", []],
  ["where", "waar", []],
  ["streak", "reeks", []],
  // Without a key the row is hidden, so reveal it to open the window.
  ["map choice", "waar", [page => page.evaluate(() => { document.querySelector("#region").closest("label").hidden = false; }),
    page => page.click("#region"), page => page.click('[data-star="K:Asia"]')]],
  ["areas", "gebieden", []],
  ["saved areas", "gebieden", [page => page.evaluate(() => localStorage.setItem("somewhere.areas.v1",
    JSON.stringify([{ id: "trip", name: "Reis", keys: ["P:Zeeland"] }]))), page => page.reload(),
    page => page.click("[data-list=trip]")]],
  ["meta guide", "metagids", [page => page.locator("#module select").first().selectOption({ index: 3 })]],
  ["scores", "scores", [page => page.evaluate(async () => {
    const { saveVisit } = await import("/src/atlas.ts");
    saveVisit({ title: "Test", actual: { lat: 52.4, lng: 4.9 }, guess: { lat: 52, lng: 5 }, km: 45, hints: 1, individual: true,
      clue: "stadsrand", game: { id: "contrast", kind: "solo", round: 1, rounds: 3, map: "Wereld", level: "easy", movement: "walk" } });
  }), page => page.reload(), page => page.click(".scoreboard summary")]],
  ["atlas rounds", "atlas", []],
  ["atlas map", "atlas", [page => page.click('[data-view="map"]'),
    page => page.locator("#module select").last().selectOption({ index: 3 })]],
  ["atlas journal", "atlas", [page => page.click('[data-view="journal"]')]],
  ["atlas quiz", "atlas", [page => page.click('[data-view="quiz"]')]],
  ["atlas quiz answered", "atlas", [page => page.click('[data-view="quiz"]'), page => answerWrong(page)]],
  ["group", "groep", []],
  ["challenges", "uitdaging", []],
  ["settings", "instellingen", []],
  ["practice", "oefenen", []],
];

// Runs in the page: composite translucent backgrounds from the root down and
// compare each text colour with the result (WCAG 2 contrast ratio).
function audit() {
  const parse = value => {
    const match = value.match(/rgba?\(([^)]+)\)/);
    if (!match) return null;
    const [r, g, b, a = 1] = match[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [r, g, b, a];
  };
  const over = (top, bottom) => {
    const a = top[3];
    return [0, 1, 2].map(i => top[i] * a + bottom[i] * (1 - a)).concat(1);
  };
  const luminance = ([r, g, b]) => {
    const channel = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  };
  const ratio = (a, b) => {
    const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  function backdrop(element) {
    const chain = [];
    for (let node = element; node; node = node.parentElement) chain.unshift(node);
    let colour = [255, 255, 255, 1];
    let image = false;
    for (const node of chain) {
      const style = getComputedStyle(node);
      const background = parse(style.backgroundColor);
      if (background && background[3] > 0) colour = over(background, colour);
      // A background picture under a translucent fill cannot be measured.
      if (style.backgroundImage !== "none" && !(background && background[3] >= 0.9)) image = node !== document.documentElement;
      else if (background && background[3] >= 0.9) image = false;
    }
    return { colour, image };
  }
  const problems = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    const element = text.parentElement;
    if (!text.textContent.trim() || seen.has(element)) continue;
    seen.add(element);
    if (element.closest("svg, option, [hidden], [aria-hidden=true], .gm-style")) continue;
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height || box.bottom < 0 || box.top > innerHeight * 3) continue;
    const style = getComputedStyle(element);
    if (style.visibility !== "visible" || Number(style.opacity) < 0.1) continue;
    const { colour, image } = backdrop(element);
    if (image) continue;
    const foreground = parse(style.color);
    const shown = over(foreground, colour);
    const size = parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.6 && Number(style.fontWeight) >= 700);
    const value = ratio(shown, colour);
    // An answered quiz disables its options, but they still have to be read.
    const disabled = element.closest(":disabled, [aria-disabled=true]") && !element.closest(".quiz-options");
    if (!disabled && value < (large ? 3 : 4.5)) {
      problems.push(`${value.toFixed(2)} ${element.tagName.toLowerCase()}${element.id ? "#" + element.id : ""}${element.className && typeof element.className === "string" ? "." + element.className.split(" ")[0] : ""} "${text.textContent.trim().slice(0, 40)}"`);
    }
  }
  return problems;
}

try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  const failures = [];
  for (const scheme of ["light", "dark"]) {
    for (const width of [1366, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: scheme });
      page.setDefaultTimeout(6000);
      await page.route("**/*", route => route.request().url().startsWith(url) ? route.continue() : route.abort());
      for (const [name, route, steps] of views) {
        await page.goto(url + "#" + route);
        await page.waitForSelector(route ? "#back:not([hidden])" : "#menu:not([hidden])");
        await page.waitForTimeout(300);
        for (const step of steps) { await step(page); await page.waitForTimeout(200); }
        for (const problem of await page.evaluate(audit)) failures.push(`${scheme} ${width} ${name}: ${problem}`);
      }
      await page.close();
    }
  }
  assert.deepEqual(failures, [], "Text below the WCAG contrast minimum:\n" + failures.join("\n"));
  console.log("Text contrast in light and dark themes OK");
} finally {
  await browser.close();
  await server.close();
}
