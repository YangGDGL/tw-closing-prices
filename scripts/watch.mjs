// Keeps asking both exchanges until each has today's closes, publishing each one as it arrives.
// GitHub often starts scheduled jobs close to an hour late, so one job starts early and does the
// waiting itself instead of relying on many schedules.
// Run: node scripts/watch.mjs   (commits and pushes data/ in the current repository)
import { execFileSync, spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";

const MARKETS = [
  { name: "上市", script: "scripts/fetch-twse.mjs", file: "data/twse.json" },
  { name: "上櫃", script: "scripts/fetch-tpex.mjs", file: "data/tpex.json" },
];
const MINUTE = 60_000;
const EVERY_MS = 10 * MINUTE;
/** Taipei minutes of the day: nothing is out before 14:00, and a day without trading ends at 18:00. */
const OPEN = 14 * 60;
const SHUT = 18 * 60;
/** Exit code of the fetch scripts when the exchange refused (HTTP 4xx): not asked again. */
const REFUSED = 2;

/** Taipei's day in the exchanges' ROC form and the minute of that day; Taipei has no DST. */
export function taipei(ms) {
  const d = new Date(ms + 8 * 60 * MINUTE);
  const two = (n) => String(n).padStart(2, "0");
  return {
    day: `${d.getUTCFullYear() - 1911}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}`,
    minute: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}

/**
 * Where a day's closes are kept for its month: overwritten each trading day, so what stays is the
 * month's last one. hellomuhua.com reads it to work out a month end nobody opened the site for.
 */
export function monthFile(file, day) {
  const m = /^(\d{3})(\d{2})\d{2}$/.exec(day ?? "");
  if (!m) return null;
  return file.replace("data/", `data/months/${Number(m[1]) + 1911}-${m[2]}/`);
}

/**
 * Asks for every market still lacking today's closes, every ten minutes until 18:00. Started at
 * any other hour (the evening run, or one delayed past midnight) it asks once.
 * Returns the markets that never gave a usable answer, and those that refused.
 */
export async function watch({ markets, now, sleep, dayOf, ask, publish, log = console.log }) {
  const start = taipei(now());
  const stay = start.minute >= 12 * 60 && start.minute < SHUT;
  if (stay && start.minute < OPEN) {
    log(`等到 14:00 再開始`);
    await sleep((OPEN - start.minute) * MINUTE);
  }
  const answered = new Set();
  const refused = new Set();
  for (;;) {
    for (const m of markets) {
      if (refused.has(m) || dayOf(m) === start.day) continue;
      const code = await ask(m);
      if (code === REFUSED) refused.add(m);
      if (code !== 0) continue;
      answered.add(m);
      await publish();
    }
    const left = markets.filter((m) => dayOf(m) !== start.day && !refused.has(m));
    if (left.length === 0) break;
    const t = taipei(now());
    log(`還沒有 ${start.day}：${left.map((m) => m.name).join("、")}`);
    if (!stay || t.day !== start.day || t.minute + EVERY_MS / MINUTE > SHUT) break;
    await sleep(EVERY_MS);
  }
  const silent = markets.filter((m) => dayOf(m) !== start.day && !answered.has(m) && !refused.has(m));
  return { silent: silent.map((m) => m.name), refused: [...refused].map((m) => m.name) };
}

const git = (...args) => execFileSync("git", args, { stdio: ["ignore", "pipe", "inherit"] }).toString();

function dayOf({ file }) {
  try {
    return JSON.parse(readFileSync(file, "utf8"))[0]?.Date ?? null;
  } catch {
    return null;
  }
}

function publish() {
  for (const m of MARKETS) {
    const to = monthFile(m.file, dayOf(m));
    if (!to) continue;
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(m.file, to);
  }
  git("add", "data/");
  if (git("diff", "--cached", "--name-only").trim() === "") return;
  git("commit", "-m", `收盤價 ${MARKETS.map((m) => `${m.name} ${dayOf(m)}`).join(" ")}`);
  git("pull", "--rebase");
  git("push");
  console.log("已存檔");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { silent, refused } = await watch({
    markets: MARKETS,
    now: Date.now,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    dayOf,
    ask: (m) => spawnSync(process.execPath, [m.script, m.file], { stdio: "inherit" }).status,
    publish,
  });
  if (refused.length > 0) console.error(`拒絕存取：${refused.join("、")}`);
  if (silent.length > 0) console.error(`沒有取得資料：${silent.join("、")}`);
  if (refused.length + silent.length > 0) process.exitCode = 1;
}
