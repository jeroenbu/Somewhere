import { mkdirSync } from "node:fs";
import { openQuota } from "./quota.mjs";

export default ({ command, mode }) => ({
  // Alleen de normale ontwikkelserver mag lokale sleutels laden.
  ...(command === "serve" && mode !== "demo"
    ? {}
    : { envDir: false, envPrefix: [] }),
  server: {
    host: "127.0.0.1",
    port: 5173,
    // Alleen Street View is gebonden aan de poort van de browsersleutel.
    strictPort: mode !== "demo",
    cors: false,
    watch: { ignored: ["**/.somewhere/**"] },
    fs: {
      deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.somewhere/**"],
    },
  },
  plugins: [
    {
      name: "somewhere-quota",
      configureServer(server) {
        let quota;
        server.httpServer?.once("close", () => quota?.close());
        server.middlewares.use("/api/quota", (req, res) => {
          res.setHeader("Cache-Control", "no-store");
          res.setHeader("Content-Type", "application/json");
          if (
            !["GET", "POST"].includes(req.method) ||
            req.headers["x-somewhere"] !== "1"
          ) {
            res.writeHead(403).end();
            return;
          }
          try {
            if (!quota) {
              mkdirSync(".somewhere", { recursive: true });
              quota = openQuota(".somewhere/usage.sqlite");
            }
            const usage = quota.check(req.method === "POST");
            res.writeHead(usage.allowed ? 200 : 429).end(JSON.stringify(usage));
          } catch {
            res.writeHead(503).end();
          }
        });
      },
    },
  ],
});
