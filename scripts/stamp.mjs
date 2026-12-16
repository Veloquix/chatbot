// Puts the package's name and build number on the first line of every .js file in its dist/, so
// whoever opens a file, in a browser's sources or in node_modules, can see which build they have.
// Run from the package's own directory, after its build. dist/cdn is left alone: the bundler has
// already put the same line on the script-tag files, and their integrity hashes are computed from it.
//
// The build number is VQ_VERSION when set, otherwise package.json's, which CI stamps before packing.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const version = process.env.VQ_VERSION || manifest.version;
if (!/^[0-9A-Za-z.+-]+$/.test(version)) {
  console.error(`Refusing odd version "${version}".`);
  process.exit(1);
}
const banner = `/*! ${manifest.name} ${version} · ${manifest.license} */\n`;

let stamped = 0;
const stamp = (/** @type {string} */ directory) => {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "cdn") {
        stamp(path);
      }
    } else if (entry.name.endsWith(".js")) {
      writeFileSync(path, banner + readFileSync(path, "utf8"));
      // One more line at the top: a leading ";" in the mappings moves the source map down with it.
      if (existsSync(`${path}.map`)) {
        const map = JSON.parse(readFileSync(`${path}.map`, "utf8"));
        map.mappings = `;${map.mappings}`;
        writeFileSync(`${path}.map`, JSON.stringify(map));
      }
      stamped += 1;
    }
  }
};
stamp(join(root, "dist"));
console.log(`${manifest.name} ${version}: stamped ${stamped} file(s)`);
