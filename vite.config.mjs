import { mkdirSync } from "node:fs";
import { openQuota } from "./server/quota.mjs";

export default ({ command, mode, isPreview }) => ({
  // Only the regular dev server should load local keys.
  ...(command === "serve" && mode === "development" && !isPreview
    ? {}
    : { envDir: false, envPrefix: [] }),
  // Cache the shared world catalogue independently of application changes.
  build: {
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: "world-data", test: /world\.json$/ }] } },
    },
  },
  preview: { host: "127.0.0.1", cors: false },
  server: {
    host: "127.0.0.1",
    port: 5173,
    // Only Street View requires the exact port in the browser key restriction.
    strictPort: mode !== "demo",
    cors: false,
    watch: { ignored: ["**/.somewhere/**"] },
    fs: {
      deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.somewhere/**"],
    },
  },
  plugins: command !== "serve" || mode !== "development" || isPreview ? [] : [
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
