// End-to-end check of the full flow in a real browser:
//   demo -> generate -> follow-up loop -> diff -> export -> history, plus a 360px overflow check.
// Usage: node scripts/e2e.mjs <base-url> [--live] [--shots <dir>]
// Connects to a running Chrome over CDP when CDP_URL is set, otherwise launches Chrome/Chromium.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const args = process.argv.slice(2);
const base = (args.find((a) => !a.startsWith("--")) ?? "http://localhost:3000").replace(/\/+$/, "") + "/";
const live = args.includes("--live");
const shotsDir = args.includes("--shots") ? args[args.indexOf("--shots") + 1] : null;
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

const browser = process.env.CDP_URL ? await chromium.connectOverCDP(process.env.CDP_URL) : await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const context = process.env.CDP_URL ? browser.contexts()[0] : await browser.newContext({ acceptDownloads: true });
const page = await context.newPage();
const problems = [];
const consoleErrors = [];
page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
page.on("pageerror", (e) => consoleErrors.push(String(e)));

process.on("uncaughtException", async (error) => {
  console.error(String(error).split("\n").slice(0, 4).join("\n"));
  await page.screenshot({ path: `${shotsDir ?? "."}/failure.png`, fullPage: true }).catch(() => {});
  process.exit(1);
});
let step = 0;
const ok = (name) => console.log(`  ok  ${name}`);
const check = (cond, name) => (cond ? ok(name) : (problems.push(name), console.log(`FAIL  ${name}`)));
const visible = (locator) => locator.first().waitFor({ state: "visible", timeout: 4000 }).then(() => true, () => false);
const shot = async (name) => shotsDir && (await page.screenshot({ path: `${shotsDir}/${String(++step).padStart(2, "0")}-${name}.png`, fullPage: true }));
const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const ready = () => page.getByRole("button", { name: /Update brief to v/ }).waitFor({ timeout: 45_000 });

await page.setViewportSize({ width: 1280, height: 900 });
await page.goto(base);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.getByRole("heading", { level: 1 }).waitFor();
check((await page.title()).includes("BriefLoop"), "landing loads");
await page.waitForFunction(() => !document.body.innerText.includes("Checking engine"), null, { timeout: 10_000 });
const badge = await page.locator("header").getByRole("button", { name: /^Engine:/ }).innerText();
check(live ? /Live/.test(badge) : /Local demo/.test(badge), `engine badge says "${badge}"`);
await shot("landing");

// 1. One-click demo
await page.getByRole("button", { name: "Run the demo" }).click();
await page.getByText("Generating…").first().waitFor();
await shot("generating");
await ready();
check(await page.getByRole("heading", { name: "TL;DR" }).isVisible(), "brief v1 renders");
for (const h of ["Key points", "Decisions", "Action items", "Risks and blockers", "Open questions", "Follow-up message draft"]) check(await visible(page.getByRole("heading", { name: h, exact: false }).first()), `section: ${h}`);
check(await visible(page.getByText("5/5 done")), "all five passes complete");
const speed = await page.locator("section", { has: page.getByRole("heading", { name: "Speed" }) }).innerText();
if (live) check(/TTFT/.test(speed) && /tok\/s|Tokens \/ sec/i.test(speed), "speed panel shows real metrics in live mode");
else check(/No model was called/.test(speed) && !/TTFT/.test(speed), "speed panel shows no latency metrics in demo mode");
await shot("brief-v1");

// 2. The loop
await page.getByRole("button", { name: "Use sample update" }).click();
await page.getByRole("button", { name: "Update brief to v2" }).click();
await page.getByRole("button", { name: "Update brief to v3" }).waitFor({ timeout: 45_000 });
check(await visible(page.getByText("Changes since v1")), "diff summary for v2");
if (!live) {
  check((await page.getByText("3 resolved").count()) > 0 && (await page.getByText("2 new").count()) > 0, "v2 diff: 3 resolved, 2 new");
  check((await page.getByText("Carried forward", { exact: true }).count()) >= 3, "carried-forward actions labelled");
}
await shot("brief-v2-diff");
await page.getByRole("switch", { name: "Show changes" }).click();
check((await page.getByText("Carried forward", { exact: true }).count()) === 0, "diff toggle hides change labels");
await page.keyboard.press("v");
await page.keyboard.press("[");
check(await visible(page.getByText("Older version")), "[ shortcut selects previous version");
await page.keyboard.press("]");
await page.getByRole("button", { name: "Use sample update" }).waitFor();
check((await page.locator("#versions-title").locator("xpath=../..").getByRole("button").count()) === 2, "version history lists 2 versions");
await page.getByRole("button", { name: "Use sample update" }).click();
await page.keyboard.press("Control+Enter");
await page.getByRole("button", { name: "Update brief to v4" }).waitFor({ timeout: 45_000 });
ok("Ctrl+Enter produced v3");

// 3. Action status edit persists
const select = page.getByRole("combobox", { name: /^Status of/ }).first();
await select.selectOption("blocked");
await page.reload();
await ready();
check((await page.getByRole("combobox", { name: /^Status of/ }).first().inputValue()) === "blocked", "manual status edit persists after reload");

// 4. Export
await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
await page.getByRole("button", { name: "Copy Markdown" }).click();
const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => "");
check(clip.includes("## Action items") && clip.includes("## What changed since v2"), "Markdown copied to clipboard");
const [download] = await Promise.all([page.waitForEvent("download", { timeout: 10_000 }).catch(() => null), page.getByRole("button", { name: ".md", exact: true }).click()]);
check(download ? /-v3\.md$/.test(download.suggestedFilename()) : false, `.md download (${download?.suggestedFilename() ?? "none"})`);
await page.getByRole("button", { name: "Share card" }).click();
check(await visible(page.getByRole("heading", { name: "Share-ready summary" })), "share card dialog opens");
await shot("share-card");
await page.keyboard.press("Escape");
await page.emulateMedia({ media: "print" });
check(!(await page.locator("header.sticky").isVisible()) && (await page.getByRole("heading", { name: "TL;DR" }).isVisible()), "print view hides chrome, keeps brief");
await shot("print");
await page.emulateMedia({ media: "screen" });

// 5. Workspace: validation, sample, upload
await page.keyboard.press("n");
await page.getByRole("heading", { name: "New brief" }).waitFor();
await page.getByLabel("Source notes").fill("too short");
check(await visible(page.getByRole("alert").filter({ hasText: "at least 40 characters" })), "validation: short input");
await page.locator('input[type="file"]').setInputFiles({ name: "standup-notes.md", mimeType: "text/markdown", buffer: Buffer.from("# Standup\nAna will fix the login bug by Friday.\nWe decided to drop IE11 support.\nRisk: the release might slip if QA is not staffed.\nWho owns the changelog?") });
check((await page.getByLabel("Source notes").inputValue()).includes("Ana will fix"), "file upload fills the editor");
await shot("workspace");
await page.getByRole("button", { name: /Generate brief/ }).click();
await ready();
check(await visible(page.getByRole("heading", { level: 1, name: /standup/i })), "uploaded notes generate a brief");
await page.keyboard.press("n");
await page.getByLabel("Source notes").fill("x".repeat(200_001));
check(await visible(page.getByRole("alert").filter({ hasText: "The limit is" })), "validation: oversized input");
await page.getByRole("button", { name: "Clear" }).click();

// 6. History: search, filter, rename, delete
await page.getByRole("link", { name: /^History/ }).click();
await page.getByRole("heading", { name: "Your briefs" }).waitFor();
check(await visible(page.getByText("2 of 2 briefs")), "history lists both briefs");
await page.keyboard.press("/");
await page.keyboard.type("checkout");
if (!live) check(await visible(page.getByText("1 of 2 briefs")), "search filters");
await page.getByLabel("Search briefs").fill("zzzz");
check(await visible(page.getByText("No briefs match")), "empty state for no results");
await page.getByRole("button", { name: "Clear search and filter" }).click();
await page.getByRole("radio", { name: "Updated" }).click();
check(await visible(page.getByText("1 of 2 briefs")), "filter: updated");
await page.getByRole("radio", { name: "All" }).click();
await shot("history");
await page.getByRole("button", { name: /^Rename/ }).first().click();
await page.getByLabel("Title").fill("Renamed brief");
await page.getByRole("button", { name: "Save" }).click();
check(await visible(page.getByRole("link", { name: "Renamed brief" })), "rename");
await page.getByRole("button", { name: "Delete Renamed brief" }).click();
check(await visible(page.getByRole("heading", { name: "Delete this brief?" })), "delete asks for confirmation");
await page.getByRole("button", { name: "Delete brief" }).click();
check(await visible(page.getByText("1 of 1 brief")), "delete removes the brief");
await page.getByRole("button", { name: "Undo" }).click();
check(await visible(page.getByText("2 of 2 briefs")), "undo restores it");

// 7. Settings affect generation
await page.keyboard.press(",");
await page.getByRole("radio", { name: "Short" }).click();
await page.getByRole("radio", { name: "Friendly" }).click();
await shot("settings");
await page.getByRole("button", { name: "Done" }).click();
await page.keyboard.press("?");
check(await visible(page.getByRole("heading", { name: "Keyboard shortcuts" })), "? opens shortcut help");
await page.keyboard.press("Escape");
await page.goto(base + "#/");
await page.getByRole("button", { name: "Generate a brief from the Incident update sample" }).click();
await ready();
if (!live) check((await page.locator("section", { has: page.getByRole("heading", { name: /^Key points/ }) }).locator("li").count()) <= 3, "short length setting applied");
await page.reload();
await ready();
ok("brief survives reload");

// 8. 360px
await page.setViewportSize({ width: 360, height: 740 });
for (const [name, hash] of [["brief", null], ["home", "#/"], ["new", "#/new"], ["history", "#/history"]]) {
  if (hash) await page.goto(base + hash);
  await page.waitForTimeout(400);
  const extra = await overflow();
  check(extra <= 0, `no horizontal overflow at 360px: ${name} (${extra}px)`);
  await shot(`mobile-${name}`);
}
await page.goto(base + "#/b/does-not-exist");
check(await visible(page.getByText("Brief not found")), "unknown brief shows an empty state");

check(consoleErrors.length === 0, `no console errors${consoleErrors.length ? ": " + consoleErrors.slice(0, 5).join(" | ") : ""}`);
await page.close();
if (!process.env.CDP_URL) await browser.close();
console.log(problems.length ? `\n${problems.length} problem(s)` : "\nAll checks passed");
process.exit(problems.length ? 1 : 0);
