// Refresh catalog-snapshot.json from the web artifact's catalog.
// Run with Bun (the artifact's runtime), from the mobile/ folder:
//   bun scripts/snapshot-catalog.mjs
// Then re-run: node scripts/build-www.mjs && npx cap sync android
// The snapshot is dated in README.md; the web app's weekly updates do
// NOT flow into the test build automatically.
import { CATALOG } from "../../../ts-spaces/secretos-de-leonida/server/src/catalog.ts";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
writeFileSync(
  join(root, "catalog-snapshot.json"),
  JSON.stringify(CATALOG, null, 2) + "\n"
);
console.log(`catalog-snapshot.json refreshed: ${CATALOG.length} secrets.`);
