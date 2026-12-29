import assert from "node:assert/strict";
import { test } from "node:test";
import { signalingServer } from "../../server/signaling.mjs";

test("Temporary invitations are single use", async (t) => {
  let now = Date.now();
  const server = signalingServer(() => now);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  async function send(action, body, status, origin = "http://127.0.0.1:5175") {
    const response = await fetch("http://127.0.0.1:" + server.address().port + "/" + action, {
      method: "POST", headers: { "Content-Type": "application/json", origin },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, status);
    return response.json();
  }
  const offer = { description: "uitnodiging" };
  await send("create", offer, 403, "https://example.org");
  await send("create", {}, 400);
  const host = await send("create", offer, 201);
  assert.match(host.code, /^[A-Z2-9]{6}$/);
  const request = { code: host.code };
  await send("poll", request, 404);
  await send("answer", { ...request, description: "ongeldig" }, 404);
  await send("poll", host, 202);
  const guest = await send("claim", request, 200);
  assert.equal(guest.description, offer.description);
  await send("claim", request, 404);
  const answer = { ...request, ticket: guest.ticket, description: "antwoord" };
  await send("answer", answer, 200);
  await send("answer", answer, 404);
  await send("poll", answer, 404);
  assert.deepEqual(await send("poll", host, 200), { description: answer.description });
  await send("poll", host, 404);
  const expired = await send("create", offer, 201);
  assert.equal(expired.expiresIn, 120);
  now += expired.expiresIn * 1000;
  await send("claim", { code: expired.code }, 404);
  const cancelled = await send("create", offer, 201);
  await send("cancel", cancelled, 200);
  await send("claim", { code: cancelled.code }, 404);
});

test("The signaling service rate limits attempts and later accepts new invitations", async (t) => {
  let now = Date.now();
  const server = signalingServer(() => now);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  async function attempt() {
    const response = await fetch("http://127.0.0.1:" + server.address().port + "/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "ONBEKEND" }),
    });
    await response.json();
    return response.status;
  }
  for (let i = 0; i < 60; i++) assert.equal(await attempt(), 404);
  assert.equal(await attempt(), 429);
  now += 60_000;
  assert.equal(await attempt(), 404);
});
