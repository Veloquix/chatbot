// Builds @veloquix/chatbot into dist/:
//
//   dist/*.js, *.d.ts        the ES module build (tsc; @microsoft/signalr stays a dependency)
//   dist/chatbot.css         the stylesheet as written, exported as "@veloquix/chatbot/style.css"
//   dist/cdn/chatbot.js      the script-tag build: one minified file with everything bundled in
//   dist/cdn/simon.js        chatbot.js with the Veloquix chat endpoint built in, for Simon customers
//   dist/cdn/chatbot.css     the stylesheet, minified
//   dist/cdn/integrity.json  Subresource Integrity hashes of the three, for pages that pin a version
//
// The version stamped into chatbot.js and simon.js is VQ_VERSION when set, otherwise package.json's.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const cdn = join(dist, "cdn");
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const version = process.env.VQ_VERSION || manifest.version;
if (!/^[0-9A-Za-z.+-]+$/.test(version)) {
  console.error(`Refusing odd version "${version}".`);
  process.exit(1);
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(cdn, { recursive: true });

const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
execFileSync(process.execPath, [tsc, "-p", "tsconfig.build.json"], { cwd: root, stdio: "inherit" });

copyFileSync(join(root, "src", "chatbot.css"), join(dist, "chatbot.css"));

const banner = `/*! Veloquix Chatbot ${version} · https://code.veloquix.com/Veloquix/chatbot · MIT */`;

/** The endpoint simon.js talks to: Simon is one hosted product, so its customers never choose one. */
const simonEndpoint = "https://omni-ingress.live.veloquix.com";

for (const [outfile, endpoint] of [["dist/cdn/chatbot.js", ""], ["dist/cdn/simon.js", simonEndpoint]]) {
  await build({
    absWorkingDir: root,
    entryPoints: ["src/cdn.ts"],
    outfile,
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["es2019"],
    minify: true,
    sourcemap: true,
    legalComments: "none",
    banner: { js: banner },
    define: {
      __VQ_CHATBOT_VERSION__: JSON.stringify(version),
      __VQ_CHATBOT_ENDPOINT__: JSON.stringify(endpoint),
      "process.env.NODE_ENV": JSON.stringify("production"),
    },
    logLevel: "warning",
  });
}

await build({
  absWorkingDir: root,
  entryPoints: ["src/chatbot.css"],
  outfile: "dist/cdn/chatbot.css",
  bundle: true,
  minify: true,
  target: ["chrome90", "firefox90", "safari14"],
  legalComments: "none",
  banner: { css: banner },
  logLevel: "warning",
});

/** @type {Record<string, string>} */
const integrity = {};
for (const file of ["chatbot.js", "simon.js", "chatbot.css"]) {
  const bytes = readFileSync(join(cdn, file));
  integrity[file] = `sha384-${createHash("sha384").update(bytes).digest("base64")}`;
  console.log(`dist/cdn/${file}  ${(bytes.length / 1024).toFixed(1)} kB`);
}
writeFileSync(join(cdn, "integrity.json"), `${JSON.stringify({ version, ...integrity }, null, 2)}\n`);
