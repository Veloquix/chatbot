import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { defineConfig, type Plugin } from "vite";

const built = fileURLToPath(new URL("../packages/core/dist/cdn/", import.meta.url));
const types: Record<string, string> = {
  "chatbot.js": "text/javascript",
  "chatbot.css": "text/css",
  "chatbot.js.map": "application/json",
  "simon.js": "text/javascript",
  "simon.js.map": "application/json",
};

/**
 * Serves the built script-tag files at the site root (/chatbot.js, /chatbot.css), the way a CDN would,
 * for cdn.html. They are read on each request, so a fresh `npm run build` is picked up at once.
 */
function builtBundle(): Plugin {
  return {
    name: "veloquix-chatbot:built-bundle",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const name = (request.url ?? "").split("?")[0]?.slice(1) ?? "";
        const type = types[name];
        if (!type) {
          next();
          return;
        }
        if (!existsSync(built + name)) {
          response.statusCode = 404;
          response.end("Not built yet: run `npm run build` first.");
          return;
        }
        response.setHeader("Content-Type", type);
        response.setHeader("Cache-Control", "no-store");
        response.end(readFileSync(built + name));
      });
    },
  };
}

// The playground (index.html) imports the core's source directly, so edits show up without a build.
// cdn.html is the other way round: it loads the built files, so it needs `npm run build` first.
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  publicDir: false,
  plugins: [builtBundle()],
  server: {
    fs: { allow: [fileURLToPath(new URL("..", import.meta.url))] },
  },
});
