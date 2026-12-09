// Build the Capacitor webDir (www/) from the web prototype — READ ONLY.
// Copies ~/workspace/ts-spaces/secretos-de-leonida/client/dist (the built
// React client) and adds, in the copy only (never in the artifact source):
//   - catalog.json        static snapshot of the 31 secrets (catalog-snapshot.json)
//   - offline-actions.js  local replacement for the server ./actions endpoint
//   - a <script> tag for the shim, injected before the React bundle.
// Re-run after any web-app change to refresh the snapshot:
//   node scripts/build-www.mjs
//   npx cap sync android   (and: npx cap sync ios, on a Mac)
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(
  root,
  "..",
  "..",
  "ts-spaces",
  "secretos-de-leonida",
  "client",
  "dist"
);
const www = join(root, "www");

if (!existsSync(join(dist, "index.html"))) {
  console.error("Web client dist not found:", dist);
  console.error("The web artifact must have a built client/dist first.");
  process.exit(1);
}

rmSync(www, { recursive: true, force: true });
cpSync(dist, www, { recursive: true });
cpSync(join(root, "catalog-snapshot.json"), join(www, "catalog.json"));
cpSync(
  join(root, "src-offline", "offline-actions.js"),
  join(www, "offline-actions.js")
);

const indexPath = join(www, "index.html");
const html = readFileSync(indexPath, "utf8");
if (html.includes("offline-actions.js")) {
  console.error("Unexpected: dist index.html already references the shim.");
  process.exit(1);
}
// The shim must load before the React bundle, so it can intercept fetch().
const injected = html.replace(
  '<script type="module"',
  '<script src="./offline-actions.js"></script>\n    <script type="module"'
);
if (injected === html) {
  console.error("Could not find the module script tag in dist index.html.");
  process.exit(1);
}
writeFileSync(indexPath, injected);

const catalog = JSON.parse(
  readFileSync(join(www, "catalog.json"), "utf8")
);
console.log(
  `www/ built from client/dist: ${catalog.length} secrets in catalog.json, offline-actions.js injected.`
);
