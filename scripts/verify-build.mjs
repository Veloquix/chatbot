// Checks the built packages the way a consumer meets them. Run after `npm run build`.
//
//   node scripts/verify-build.mjs [widget|relay]
//
// The widget (packages/) and the Node relay (relay/node) are built and released apart, so either can
// be checked alone; with no argument both are.
//
//   - every file a package.json exports is there
//   - each package imports under plain Node, with no browser around (server rendering does exactly this)
//   - the script-tag files are self-contained and their integrity hashes are right
//   - every built .js file names its package and build number on its first line
//   - the plugins ship the same stylesheet as the core
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
/** @type {string[]} */
const problems = [];
const check = (/** @type {unknown} */ ok, /** @type {string} */ what) => {
  if (!ok) {
    problems.push(what);
  }
};
const read = (/** @type {string[]} */ ...parts) => readFileSync(join(root, ...parts));

const part = process.argv[2] ?? "all";
if (!["all", "widget", "relay"].includes(part)) {
  console.error(`verify-build: "${part}" is not widget or relay.`);
  process.exit(2);
}
const widget = part !== "relay";
const relay = part !== "widget";

const packages = {
  ...(widget && {
    "packages/core": "@veloquix/chatbot",
    "packages/react": "@veloquix/chatbot-react",
    "packages/vue": "@veloquix/chatbot-vue",
  }),
  ...(relay && { "relay/node": "@veloquix/chatbot-relay" }),
};

for (const [directory, name] of Object.entries(packages)) {
  const manifest = JSON.parse(read(directory, "package.json").toString());
  check(manifest.name === name, `${directory} is named ${manifest.name}, expected ${name}`);
  /** @type {string[]} */
  const targets = [];
  const collect = (/** @type {unknown} */ value) => {
    if (typeof value === "string") {
      targets.push(value);
    } else if (value && typeof value === "object") {
      Object.values(value).forEach(collect);
    }
  };
  collect(manifest.exports);
  collect([manifest.main, manifest.module, manifest.types, manifest.style]);
  for (const target of new Set(targets)) {
    check(existsSync(join(root, directory, target)), `${name} exports ${target}, which was not built`);
  }
  const entry = read(directory, "dist", "index.js").toString();
  check(entry.startsWith(`/*! ${name} ${manifest.version} `), `${name}'s dist/index.js does not start with its name and build number`);
  for (const file of ["README.md", "LICENSE"]) {
    check(existsSync(join(root, directory, file)), `${name} has no ${file}`);
  }
}

// No window, no document: this is what a server-rendered app does when it imports the packages.
// They are loaded by name, as built, so this script type-checks before anything has been.
check(typeof globalThis.document === "undefined", "this check must run without a DOM");
const load = (/** @type {string} */ name) => import(name);
if (widget) {
  const core = await load("@veloquix/chatbot");
  const react = await load("@veloquix/chatbot-react");
  const vue = await load("@veloquix/chatbot-vue");
  for (const name of ["createChatbot", "ChatController", "ChatClient", "ChatSessionError", "themeVariables", "defaultText"]) {
    check(name in core, `@veloquix/chatbot does not export ${name}`);
    check(name in react, `@veloquix/chatbot-react does not re-export ${name}`);
    check(name in vue, `@veloquix/chatbot-vue does not re-export ${name}`);
  }
  check("Chatbot" in react && "useChatbot" in react, "@veloquix/chatbot-react is missing Chatbot or useChatbot");
  check("Chatbot" in vue && "useChatbot" in vue && "VeloquixChatbot" in vue, "@veloquix/chatbot-vue is missing Chatbot, useChatbot or the plugin");
  try {
    core.createChatbot({ channelId: "c1", endpoint: "https://chat.example" });
    check(false, "createChatbot did not refuse to run without a page");
  } catch (error) {
    check(/needs a page/.test(String(error)), `createChatbot failed oddly without a page: ${error}`);
  }
  // A controller may be made anywhere; it only reaches for the browser when it connects.
  new core.ChatController({ channelId: "c1", endpoint: "https://chat.example" }).destroy();

  const script = read("packages", "core", "dist", "cdn", "chatbot.js").toString();
  const stylesheet = read("packages", "core", "dist", "cdn", "chatbot.css").toString();
  const integrity = JSON.parse(read("packages", "core", "dist", "cdn", "integrity.json").toString());
  check(script.includes("VeloquixChatbot"), "chatbot.js does not define VeloquixChatbot");
  check(!/^\s*(import|export)\s/m.test(script), "chatbot.js is not self-contained: it still has module syntax");
  check(script.startsWith(`/*! Veloquix Chatbot ${integrity.version} `), `chatbot.js does not start with build number ${integrity.version}`);
  check(script.includes(JSON.stringify(integrity.version)), `chatbot.js is not stamped with version ${integrity.version}`);
  const simon = read("packages", "core", "dist", "cdn", "simon.js").toString();
  check(simon.startsWith(`/*! Veloquix Chatbot ${integrity.version} `), `simon.js does not start with build number ${integrity.version}`);
  check(!/^\s*(import|export)\s/m.test(simon), "simon.js is not self-contained: it still has module syntax");
  check(simon.includes("https://omni-ingress.live.veloquix.com"), "simon.js lost its built-in endpoint");
  check(!script.includes("omni-ingress.live.veloquix.com"), "chatbot.js has an endpoint built in");
  check(stylesheet.includes("--vq-chatbot-stylesheet"), "chatbot.css lost the marker the script looks for");
  check(stylesheet.includes("@starting-style"), "chatbot.css lost its opening transition");
  for (const file of ["chatbot.js", "simon.js", "chatbot.css"]) {
    const hash = `sha384-${createHash("sha384").update(read("packages", "core", "dist", "cdn", file)).digest("base64")}`;
    check(integrity[file] === hash, `integrity.json is out of date for ${file}`);
  }

  const source = read("packages", "core", "src", "chatbot.css");
  for (const copy of [["core", "dist", "chatbot.css"], ["react", "dist", "style.css"], ["vue", "dist", "style.css"]]) {
    check(read("packages", ...copy).equals(source), `packages/${copy.join("/")} differs from the core's stylesheet`);
  }
}

if (relay) {
  const built = await load("@veloquix/chatbot-relay");
  check("ChatRelay" in built && "ChatRelayError" in built, "@veloquix/chatbot-relay is missing ChatRelay or ChatRelayError");
}

if (problems.length > 0) {
  console.error(`The build has ${problems.length} problem(s):\n${problems.map((problem) => `  - ${problem}`).join("\n")}`);
  process.exit(1);
}
console.log(`Build verified: ${Object.values(packages).join(", ")}${widget ? " and the script-tag files" : ""}.`);
