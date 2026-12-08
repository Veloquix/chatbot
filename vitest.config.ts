import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

// Tests run against the core's source, so nothing has to be built first. The relay's tests ask for
// a Node environment themselves; everything else gets a DOM.
export default defineConfig({
  resolve: {
    alias: {
      "@veloquix/chatbot": fileURLToPath(new URL("./packages/core/src/index.ts", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    include: ["packages/*/src/**/*.test.ts", "packages/relay/node/src/**/*.test.ts"],
    // The stylesheet is read as text by a test that holds it to the theme's keys.
    css: true,
    restoreMocks: true,
  },
});
