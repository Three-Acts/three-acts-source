import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { numberFromText, numberText } from "../src/lib/number-text";

describe("numberFromText", () => {
  it("reads a number however people write it", () => {
    const written: Record<string, number> = {
      "0": 0, "7": 7, "12.": 12, ".5": 0.5, "12.50": 12.5, "-3": -3, "−3": -3, "+4": 4, " 12 ": 12, "007": 7,
      "1,299.00": 1299, "1,299": 1299, "1,234,567.89": 1234567.89, "12,345": 12345,
      "12,50": 12.5, "12,5": 12.5, "12,": 12, "0,125": 0.125, ",5": 0.5,
      "1 299": 1299, "1 299,50": 1299.5, "1\u00a0299.50": 1299.5, "1\u202f299": 1299,
      "1.299,00": 1299, "1.234.567": 1234567, "1.299": 1.299,
      "$1,299.00": 1299, "£1,299": 1299, "R1 299,00": 1299, "R 1,299": 1299, "ZAR 1299": 1299, "1.299,00 €": 1299, "US$5": 5, "-$5": -5, "1299 ZAR": 1299
    };
    for (const [text, number] of Object.entries(written)) assert.equal(numberFromText(text), number, text);
  });

  it("refuses text it would have to guess at", () => {
    for (const text of ["", " ", "-", ".", ",", "abc", "12abc", "12 apples", "1,29,900", "1,299,00", "1.2.3", "12 50", "1,2 3", "--1", "1-2", "$", "1e5", "0x10", "Infinity", "12%", "1/2", "10:30", "12 MIL", "SKU 12", "1\t299", "1\n299", "1\r\n299"]) {
      assert.equal(numberFromText(text), undefined, text);
    }
  });

  it("reads back every number it shows", () => {
    for (const number of [0, -1, 0.1, 1299, 1299.5, 1.299, 123456789.12, 0.000001, 1e15]) assert.equal(numberFromText(numberText(number)), number);
  });
});
