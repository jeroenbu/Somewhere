import assert from "node:assert/strict";

export async function dailyRound(newPage, server, width, blocked = false) {
  let reservations = 0;
  const page = await newPage(server, { width, height: 800 }, route => {
    if (route.request().method() === "POST") {
      reservations++;
      if (blocked) return route.fulfill({ status: 429 });
    }
    return route.fulfill({ json: { allowed: true, remaining: 5, limit: 6 } });
  });
  await page.clock.setFixedTime(new Date("2026-02-20T13:00:00Z"));
  await page.click('a[href="#vandaag"]');
  await page.waitForSelector("#play");
  assert.ok(await page.isHidden("#settings"));
  assert.equal(reservations, 0);
  await page.click("#play");
  if (blocked) {
    await page.waitForSelector("#error:not(:empty)");
    assert.equal(await page.evaluate(() => window.calls.panoramas), 0);
    await page.close();
    return;
  }
  await page.waitForSelector("#game");
  assert.equal(reservations, 1);
  assert.equal(await page.innerText("#status"), "De plek van vandaag");
  assert.ok(await page.isDisabled("#guess"));
  const messages = [];
  for (let i = 0; i < 4; i++) {
    await page.click("#hints button");
    messages.push(await page.innerText("#hints span"));
  }
  if (await page.isEnabled("#hints button")) {
    await page.click("#hints button");
    assert.match(await page.innerText("#hints span"), /Binnen [0-9]+ km van /);
  }
  assert.ok(await page.isDisabled("#hints button"));
  assert.match(messages[0], /wegmarkeringen/);
  assert.match(messages[1], /halfrond/);
  assert.equal(new Set(messages).size, 4);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.click("#extras summary");
  await page.fill("#note", "Nederland");
  await page.selectOption("#area", "NL");
  await page.selectOption("#radius", "250");
  await page.click("#map");
  await page.click("#hints summary");
  await page.waitForFunction(() => document.querySelector("#hints summary").textContent === "Metagids");
  const count = await page.innerText("#hints small");
  await page.selectOption("#language", "en");
  assert.equal(await page.innerText("#status"), "Place of the day");
  assert.equal(await page.innerText("#hints summary"), "Meta guide");
  assert.equal(await page.inputValue("#note"), "Nederland");
  assert.equal(await page.inputValue("#radius"), "250");
  assert.equal(await page.inputValue("#area"), "NL");
  assert.equal(await page.innerText("#area option:checked"), "Netherlands");
  assert.equal(await page.innerText("#guess"), "Confirm my guess");
  await page.click("#hints summary");
  await page.click("#hints summary");
  assert.equal(await page.innerText("#hints small"), count);
  await page.click("#guess");
  assert.match(await page.innerText("#answer"), /including meta/);
  await page.selectOption("#language", "nl");
  assert.match(await page.innerText("#answer"), /inclusief meta/);
  assert.equal(reservations, 1);
  assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("somewhere.atlas.")).length), 1);
  assert.ok(await page.isHidden("#hints"));
  assert.ok((await page.innerText("#answer")).includes(messages[3]));
  const calls = await page.evaluate(() => window.calls);
  assert.equal(calls.mapOptions.zoomControl, true);
  assert.equal(calls.panoramas, 1);
  assert.equal(calls.viewers, 1);
  assert.deepEqual(calls.labels, ["?", "!"]);
  assert.equal(calls.fits, 1);
  await page.click("#back");
  await page.click('a[href="#atlas"]');
  await page.waitForSelector(".log-progress");
  assert.match(await page.innerText(".log-result"), /inclusief meta/);
  await page.close();
  console.log("Daily Street View and hints", width, "OK");
  return calls.search;
}
