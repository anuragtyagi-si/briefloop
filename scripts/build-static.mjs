// Builds the static export for GitHub Pages into ./out.
// A static host cannot run the /api routes, so they are moved aside for the duration of the
// build (Next.js refuses to export dynamic route handlers) and restored afterwards.
// The exported app detects NEXT_PUBLIC_STATIC_EXPORT and runs in local demo mode only.
import { spawnSync } from "node:child_process";
import { existsSync, renameSync, rmSync, writeFileSync } from "node:fs";

const api = "src/app/api";
const stash = ".api-stash";
const basePath = process.env.BRIEFLOOP_BASE_PATH ?? "/briefloop";

if (existsSync(stash)) throw new Error(`${stash} already exists. Restore it to ${api} before building.`);
rmSync("out", { recursive: true, force: true });
renameSync(api, stash);
let status = 1;
try {
  status = spawnSync("npx", ["next", "build"], {
    stdio: "inherit",
    env: { ...process.env, BRIEFLOOP_STATIC: "1", BRIEFLOOP_BASE_PATH: basePath },
  }).status ?? 1;
} finally {
  renameSync(stash, api);
}
if (status === 0) writeFileSync("out/.nojekyll", "");
process.exit(status);
