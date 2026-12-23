// Downloads TPEx's official daily closing prices (上櫃股票收盤行情, open data set 11371)
// and keeps the fields hellomuhua.com reads: date, code, name and close.
// Run: node scripts/fetch-tpex.mjs [output path]. Exits non-zero and leaves the old file
// alone when the answer is missing or looks wrong, so a bad day never replaces a good one.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const SOURCE = "https://www.tpex.org.tw/openapi/v1/tpex_mainboard_quotes";
const TRIES = 4;
const TIMEOUT_MS = 60_000;
const WAIT_MS = 30_000;
/** A normal day lists about a thousand symbols; far fewer means a broken answer. */
const MIN_ROWS = 500;
const FIELDS = ["Date", "SecuritiesCompanyCode", "CompanyName", "Close"];

/** The four fields as trimmed text, or null for a row that is not a listing. */
export function slim(row) {
  if (!row || typeof row !== "object") return null;
  const out = {};
  for (const f of FIELDS) {
    const v = row[f];
    if (typeof v !== "string" && typeof v !== "number") return null;
    out[f] = String(v).trim();
  }
  return /^\d{7}$/.test(out.Date) && out.SecuritiesCompanyCode ? out : null;
}

/** The rows to publish, sorted by code; throws when the answer cannot be trusted. */
export function toPublish(rows) {
  if (!Array.isArray(rows)) throw new Error("answer is not a list");
  const kept = rows.map(slim).filter(Boolean);
  if (kept.length < MIN_ROWS) throw new Error(`only ${kept.length} rows`);
  const dates = new Set(kept.map((r) => r.Date));
  if (dates.size !== 1) throw new Error(`mixed dates: ${[...dates].join(", ")}`);
  return kept.sort((a, b) => a.SecuritiesCompanyCode.localeCompare(b.SecuritiesCompanyCode));
}

/** One row per line, so each day's change is easy to read in the history. */
export function render(rows) {
  return `[\n${rows.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`;
}

async function download() {
  let last;
  for (let i = 1; i <= TRIES; i++) {
    try {
      const res = await fetch(SOURCE, {
        headers: { Accept: "application/json", "User-Agent": "tw-closing-prices (GitHub Actions)" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status >= 400 && res.status < 500) throw Object.assign(new Error(`HTTP ${res.status}`), { final: true });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      last = e;
      console.error(`try ${i}/${TRIES} failed: ${e.message}`);
      if (e.final || i === TRIES) break;
      await new Promise((r) => setTimeout(r, WAIT_MS));
    }
  }
  throw last;
}

async function main() {
  const out = process.argv[2] ?? "data/tpex.json";
  const rows = toPublish(await download());
  const day = rows[0].Date;
  const old = await readFile(out, "utf8").then(JSON.parse, () => []);
  if (Array.isArray(old) && old[0]?.Date > day) {
    console.log(`kept ${out}: it already has ${old[0].Date}, the source gave ${day}`);
    return;
  }
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, render(rows));
  console.log(`wrote ${rows.length} rows for ${day} to ${out}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(`not updated: ${e.message}`);
    process.exit(e.final ? 2 : 1); // 2: the exchange refused (HTTP 4xx)
  });
}
