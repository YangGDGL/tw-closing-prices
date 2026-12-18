import assert from "node:assert/strict";
import { test } from "node:test";

import { render, slim, toPublish } from "../scripts/fetch-tpex.mjs";

const row = (code, close = "10.5", date = "1151217") => ({
  Date: date,
  SecuritiesCompanyCode: ` ${code} `,
  CompanyName: " 名稱 ",
  Close: close,
  TradingShares: "1,000",
});
const many = (n, date) => Array.from({ length: n }, (_, i) => row(String(1000 + i), "1", date));

test("keeps only the four fields, trimmed", () => {
  assert.deepEqual(slim(row("6488", " 533.00 ")), {
    Date: "1151217",
    SecuritiesCompanyCode: "6488",
    CompanyName: "名稱",
    Close: "533.00",
  });
  assert.equal(slim(null), null);
  assert.equal(slim({ Date: "x", SecuritiesCompanyCode: "1" }), null);
  assert.equal(slim(row("1", "1", "2026-12-17")), null);
});

test("refuses short, mixed or broken answers", () => {
  assert.throws(() => toPublish({ error: "x" }), /not a list/);
  assert.throws(() => toPublish(many(10)), /only 10 rows/);
  assert.throws(() => toPublish([...many(600), row("9999", "1", "1151216")]), /mixed dates/);
});

test("sorts by code and writes one row per line", () => {
  const rows = toPublish([row("6488"), ...many(600)]);
  assert.equal(rows.at(-1).SecuritiesCompanyCode, "6488");
  const text = render(rows.slice(0, 2));
  assert.equal(text.split("\n").length, 5);
  assert.deepEqual(JSON.parse(text), rows.slice(0, 2));
});
