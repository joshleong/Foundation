import test from "node:test";
import assert from "node:assert/strict";
import { formatValue, yearColumns } from "../src/lib/cellText.ts";

test("a column of years is written as years, a column of amounts as amounts", () => {
  const cell = (raw: string, value: unknown) => ({ raw, value });
  const years = yearColumns([
    ["0,0", cell("Year", "Year")], ["0,1", cell("2026", 2026)], ["0,2", cell("2027", 2027)],
    ["1,1", cell("1250", 1250)], ["1,2", cell("2040", 2040)],
    ["2,1", cell("Q1", "Q1")], ["2,2", cell("2027", 2027)],
    ["3,1", cell("=2000+27", 2027)],
  ]);
  assert.deepEqual([...years].sort(), [0, 2]);
  assert.equal(formatValue(2027, true), "2027");
  assert.equal(formatValue(2040, false), "2,040");
});
