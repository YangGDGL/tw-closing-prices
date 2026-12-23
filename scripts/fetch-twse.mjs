// Downloads TWSE's daily closing prices (盤後資訊 > 個股日成交資訊) and keeps the fields
// hellomuhua.com reads: date, code, name and close, named as in TWSE's own open data set 11549.
// TWSE's openapi copy of this list is only refreshed the next morning; the exchange's site has
// it the same afternoon, so this copies that one.
// Run: node scripts/fetch-twse.mjs [output path]. Exits non-zero and leaves the old file alone
// when the answer is missing or looks wrong, so a bad day never replaces a good one.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { render } from "./fetch-tpex.mjs";

const SOURCE = "https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY_ALL?response=json";
const TRIES = 4;
const TIMEOUT_MS = 60_000;
const WAIT_MS = 30_000;
/** A normal day lists over a thousand symbols; far fewer means a broken answer. */
const MIN_ROWS = 800;

/** "20261218" → "1151218", the ROC date TWSE's open data uses. */
export function rocFromIso(text) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(text ?? "").trim());
  return m ? `${Number(m[1]) - 1911}${m[2]}${m[3]}` : null;
}

/** One CSV line into cells: quoted cells may hold commas; TWSE writes some codes as ="0050". */
export function csvCells(line) {
  const cells = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      cells.push(cur);
      cur = "";
    } else cur += c;
  }
  cells.push(cur);
  return cells.map((v) => v.trim().replace(/^=/, "").replace(/^"(.*)"$/, "$1").trim());
}

/**
 * The same shape as the JSON answer from the CSV one. The site sometimes answers CSV even when
 * asked for JSON; lines before the header (a title) and after the table (notes) are dropped.
 */
export function fromCsv(text) {
  const lines = String(text).replace(/^\uFEFF/, "").split(/\r?\n/);
  const head = lines.findIndex((l) => l.includes("證券代號") && l.includes("收盤價"));
  if (head < 0) throw new Error("no header line");
  const fields = csvCells(lines[head]);
  const data = lines
    .slice(head + 1)
    .map(csvCells)
    .filter((r) => r.length >= fields.length);
  return { fields, data };
}

/** The rows to publish, sorted by code; throws when the answer cannot be trusted. */
export function toPublish(answer) {
  if (!answer || typeof answer !== "object") throw new Error("answer is not an object");
  if (answer.stat !== undefined && answer.stat !== "OK") throw new Error(`stat ${answer.stat}`);
  const { fields, data } = answer;
  if (!Array.isArray(fields) || !Array.isArray(data)) throw new Error("no fields or data");
  const at = (name) => fields.findIndex((f) => String(f).trim() === name);
  const col = { date: at("日期"), code: at("證券代號"), name: at("證券名稱"), close: at("收盤價") };
  if (col.code < 0 || col.name < 0 || col.close < 0) throw new Error(`fields: ${fields.join(",")}`);
  const day = rocFromIso(answer.date);
  const kept = [];
  for (const r of data) {
    if (!Array.isArray(r)) continue;
    const Date = col.date >= 0 ? String(r[col.date] ?? "").trim() : day;
    const Code = String(r[col.code] ?? "").trim();
    const Name = String(r[col.name] ?? "").trim();
    const ClosingPrice = String(r[col.close] ?? "").replaceAll(",", "").trim();
    if (!/^\d{7}$/.test(Date ?? "") || !Code) continue;
    kept.push({ Date, Code, Name, ClosingPrice });
  }
  if (kept.length < MIN_ROWS) throw new Error(`only ${kept.length} rows`);
  const dates = new Set(kept.map((r) => r.Date));
  if (dates.size !== 1) throw new Error(`mixed dates: ${[...dates].join(", ")}`);
  return kept.sort((a, b) => a.Code.localeCompare(b.Code));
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
      const text = await res.text();
      return text.trimStart().startsWith("{") ? JSON.parse(text) : fromCsv(text);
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
  const out = process.argv[2] ?? "data/twse.json";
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
