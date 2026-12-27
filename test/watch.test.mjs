import assert from "node:assert/strict";
import { test } from "node:test";

import { taipei, watch, monthFile } from "../scripts/watch.mjs";

const TODAY = "1151224";
const OLD = "1151223";
/** `ready` is the Taipei HH:MM each market's closes come out; `codes` forces an exit code. */
async function run(startAt, ready, codes = {}) {
  let clock = Date.parse(`2026-12-24T${startAt}:00+08:00`);
  const hhmm = () => new Date(clock + 8 * 3600_000).toISOString().slice(11, 16);
  const markets = ["twse", "tpex"].map((name) => ({ name, day: OLD }));
  const asks = [];
  const published = [];
  const result = await watch({
    markets,
    now: () => clock,
    sleep: async (ms) => void (clock += ms),
    dayOf: (m) => m.day,
    ask: async (m) => {
      asks.push(`${m.name} ${hhmm()}`);
      if (codes[m.name]) return codes[m.name];
      if (ready[m.name] && hhmm() >= ready[m.name]) m.day = TODAY;
      return 0;
    },
    publish: async () => void published.push(hhmm()),
    log: () => {},
  });
  return { ...result, asks, markets, end: hhmm() };
}

test("Taipei day and minute", () => {
  assert.deepEqual(taipei(Date.parse("2026-12-23T16:30:00Z")), { day: "1151224", minute: 30 });
});

test("waits for 14:00, then asks each market until it has today's closes", async () => {
  const r = await run("13:10", { twse: "14:15", tpex: "16:05" });
  assert.equal(r.asks[0], "twse 14:00");
  assert.equal(r.asks.filter((a) => a.startsWith("twse")).at(-1), "twse 14:20");
  assert.equal(r.end, "16:10");
  assert.deepEqual([r.silent, r.refused], [[], []]);
});

test("a day without trading ends by 18:00 and is not a failure", async () => {
  const r = await run("13:57", {});
  assert.ok(r.end > "17:45" && r.end <= "18:00", r.end);
  assert.deepEqual([r.silent, r.refused], [[], []]);
});

test("in the evening or after midnight it asks once", async () => {
  assert.equal((await run("22:26", {})).asks.length, 2);
  assert.equal((await run("00:30", {})).asks.length, 2);
});

test("a refusal is not asked again; the other market goes on", async () => {
  const r = await run("14:00", { twse: "14:20" }, { tpex: 2 });
  assert.equal(r.asks.filter((a) => a.startsWith("tpex")).length, 1);
  assert.deepEqual(r.refused, ["tpex"]);
  assert.equal(r.markets[0].day, TODAY);
});

test("no usable answer all day is reported", async () => {
  assert.deepEqual((await run("17:30", { twse: "14:00" }, { tpex: 1 })).silent, ["tpex"]);
});

test("每月檔案放在西元年月的資料夾，日期不對時不存", () => {
  assert.equal(monthFile("data/twse.json", "1151231"), "data/months/2026-12/twse.json");
  assert.equal(monthFile("data/tpex.json", "1160129"), "data/months/2027-01/tpex.json");
  assert.equal(monthFile("data/twse.json", null), null);
  assert.equal(monthFile("data/twse.json", "2026-12-31"), null);
});
