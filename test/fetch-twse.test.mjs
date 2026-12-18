import assert from "node:assert/strict";
import { test } from "node:test";

import { csvCells, fromCsv, rocFromIso, toPublish } from "../scripts/fetch-twse.mjs";

const FIELDS = ["日期", "證券代號", "證券名稱", "成交股數", "成交金額", "開盤價", "最高價", "最低價", "收盤價", "漲跌價差", "成交筆數"];
const row = (code, close = "10.50", date = "1151218") => [date, ` ${code} `, " 名稱 ", "1", "1", "1", "1", "1", close, "0", "1"];
const many = (n, date) => Array.from({ length: n }, (_, i) => row(String(1000 + i), "1", date));

test("ROC date from the exchange's yyyymmdd", () => {
  assert.equal(rocFromIso("20261218"), "1151218");
  assert.equal(rocFromIso("2026-12-18"), null);
});

test("keeps date, code, name and close under the open-data names", () => {
  const rows = toPublish({ stat: "OK", date: "20261218", fields: FIELDS, data: [...many(900), row("2330", "2,125.00")] });
  assert.equal(rows.length, 901);
  assert.deepEqual(rows.find((r) => r.Code === "2330"), {
    Date: "1151218",
    Code: "2330",
    Name: "名稱",
    ClosingPrice: "2125.00",
  });
});

test("takes the day from the answer when rows have no date column", () => {
  const fields = FIELDS.slice(1);
  const data = many(900).map((r) => r.slice(1));
  assert.equal(toPublish({ stat: "OK", date: "20261218", fields, data })[0].Date, "1151218");
});

test("refuses short, mixed or broken answers", () => {
  assert.throws(() => toPublish(null), /not an object/);
  assert.throws(() => toPublish({ stat: "很抱歉，沒有符合條件的資料!" }), /stat/);
  assert.throws(() => toPublish({ stat: "OK", fields: ["x"], data: [] }), /fields/);
  assert.throws(() => toPublish({ stat: "OK", fields: FIELDS, data: many(10) }), /only 10 rows/);
  assert.throws(
    () => toPublish({ stat: "OK", fields: FIELDS, data: [...many(900), row("9999", "1", "1151217")] }),
    /mixed dates/,
  );
});

test("reads the CSV answer the site gives instead of JSON", () => {
  assert.deepEqual(csvCells('"1151218","=""0050""","元大台灣50","2,125.00"'), ["1151218", "0050", "元大台灣50", "2,125.00"]);
  assert.deepEqual(csvCells('1151218,="0050",元大台灣50,"2,125.00"'), ["1151218", "0050", "元大台灣50", "2,125.00"]);
  const line = (code) => `"1151218","${code}","名稱","1","1","1","1","1","2,125.00","35.00","1"`;
  const text = [
    "\uFEFF115年12月18日 全部 個股日成交資訊",
    FIELDS.map((f) => `"${f}"`).join(","),
    ...Array.from({ length: 900 }, (_, i) => line(String(1000 + i))),
    line("2330"),
    "",
    '"說明："',
  ].join("\r\n");
  const rows = toPublish(fromCsv(text));
  assert.equal(rows.length, 901);
  assert.equal(rows.find((r) => r.Code === "2330").ClosingPrice, "2125.00");
});
