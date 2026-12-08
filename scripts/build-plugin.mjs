// Builds a framework plugin (packages/react, packages/vue) into its dist/: the ES module build with
// tsc, and a copy of the core's stylesheet as style.css, so an app imports everything it needs from
// the one package it installed. Run from the package's own directory, after the core has been built.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repository = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = process.cwd();
const stylesheet = join(repository, "packages", "core", "src", "chatbot.css");

if (!existsSync(join(repository, "packages", "core", "dist", "index.d.ts"))) {
  console.error("packages/core has not been built: run `npm run build -w @veloquix/chatbot` first.");
  process.exit(1);
}

rmSync(join(root, "dist"), { recursive: true, force: true });
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
execFileSync(process.execPath, [tsc, "-p", "tsconfig.build.json"], { cwd: root, stdio: "inherit" });
copyFileSync(stylesheet, join(root, "dist", "style.css"));
