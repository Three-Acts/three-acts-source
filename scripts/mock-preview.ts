import { randomBytes } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Plugin } from "vite";

// Use the site's own build pipeline. Neither the renderer secret nor any part
// of the website checkout belongs in Source's browser bundle.
async function startRenderer() {
  const entry = pathToFileURL(resolve("../three-acts-web/scripts/draft-preview/server.mjs")).href;
  const { previewServer } = await import(/* @vite-ignore */ entry);
  const secret = randomBytes(32).toString("hex");
  const server: Server = previewServer({
    workspace: "default", site: "main", secret,
    mediaOrigin: "https://picsum.photos", cacheNavigation: true
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Preview server has no port.");
  return { server, secret, assetOrigin: "http://127.0.0.1:" + address.port };
}

export function mockPreview(): Plugin {
  return {
    name: "source-local-drafts",
    apply: "serve",
    configureServer(vite) {
      let renderer: ReturnType<typeof startRenderer> | undefined;
      vite.httpServer?.once("close", () => {
        void renderer?.then(({ server }) => server.close()).catch(() => {});
      });
      vite.middlewares.use("/__source-preview", async (req, res) => {
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("Content-Type", "application/json");
        const finish = (status: number, data = {}) => {
          res.writeHead(status).end(JSON.stringify(data));
        };
        const host = req.headers.host ?? "";
        if (req.method !== "POST" || req.headers["content-type"] !== "application/json" ||
            !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") ||
            !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ||
            req.headers.origin !== "http://" + host) return finish(403);
        const controller = new AbortController();
        res.on("close", () => controller.abort());
        try {
          const chunks = [];
          let size = 0;
          for await (const chunk of req) {
            size += chunk.length;
            if (size > 3584 * 1024) return finish(413);
            chunks.push(chunk);
          }
          const { collections, target, path, features, navigation } = JSON.parse(Buffer.concat(chunks).toString());
          renderer ??= startRenderer().catch((error) => { renderer = undefined; throw error; });
          const { assetOrigin, secret } = await renderer;
          const result = await fetch(assetOrigin + "/render", {
            method: "POST", redirect: "error", signal: controller.signal,
            headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" },
            body: JSON.stringify({ workspace: "default", site: "main", features, collections, target, path, navigation })
          });
          finish(result.status, { ...await result.json(), assetOrigin });
        } catch {
          if (!res.destroyed) finish(503);
        }
      });
    }
  };
}
