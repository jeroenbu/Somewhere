import { createServer } from "node:http";
import { randomInt, randomUUID } from "node:crypto";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const lifetime = 120_000;
const maxBytes = 32_768;

// Keep offers and answers only in memory. Never include codes or
// connection details in URLs, logs or persistent storage.
export function signalingServer(now = Date.now) {
  const rooms = new Map();
  let attempts = 0;
  let reset = 0;
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    function reply(status, body = {}) {
      res.writeHead(status).end(JSON.stringify(body));
    }
    const origin = req.headers.origin;
    if (origin && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) return reply(403);
    if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "POST");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") return reply(204);
    if (req.method !== "POST" || req.headers["content-type"] !== "application/json")
      return reply(400);
    if (Number(req.headers["content-length"]) > maxBytes) return reply(413);
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > maxBytes) return reply(413);
        chunks.push(chunk);
      }
      const { code, ticket, description } = JSON.parse(Buffer.concat(chunks).toString());
      if (req.url === "/create" || req.url === "/claim") {
        // For small private groups. Count attempts with unknown codes too.
        if (now() >= reset) {
          attempts = 0;
          reset = now() + 60_000;
        }
        if (++attempts > 60) return reply(429);
      }
      if (req.url === "/create") {
        if (typeof description !== "string" || !description) return reply(400);
        let id;
        do {
          id = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("");
        } while (rooms.has(id));
        const host = randomUUID();
        const timer = setTimeout(() => rooms.delete(id), lifetime).unref();
        rooms.set(id, { host, description, timer, expires: now() + lifetime });
        return reply(201, { code: id, ticket: host, expiresIn: lifetime / 1000 });
      }
      const room = rooms.get(code);
      if (!room || room.expires <= now()) return reply(404);
      if (req.url === "/claim" && !room.guest) {
        room.guest = randomUUID();
        const description = room.description;
        delete room.description;
        return reply(200, { description, ticket: room.guest });
      }
      if (req.url === "/answer" && room.guest && ticket === room.guest && !room.answer) {
        if (typeof description !== "string" || !description) return reply(400);
        room.answer = description;
        return reply(200);
      }
      if (ticket !== room.host || !["/poll", "/cancel"].includes(req.url)) return reply(404);
      if (req.url === "/poll" && !room.answer) return reply(202);
      clearTimeout(room.timer);
      rooms.delete(code);
      return reply(200, req.url === "/poll" ? { description: room.answer } : {});
    } catch {
      return reply(400);
    }
  });
  server.once("close", () => {
    for (const room of rooms.values()) clearTimeout(room.timer);
    rooms.clear();
  });
  return server;
}

if (import.meta.main) {
  signalingServer().listen(5180, "127.0.0.1", () => {
    console.log("Signaling service listening on http://127.0.0.1:5180");
  });
}
