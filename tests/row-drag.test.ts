import assert from "node:assert/strict";
import { test } from "node:test";
import { gapTop, landingIndex, rowShift } from "../src/lib/row-drag.ts";

// Two plain rows, a tall one with choices under it, and a plain one.
const rows = [{ top: 0, height: 50 }, { top: 50, height: 50 }, { top: 100, height: 170 }, { top: 270, height: 50 }];

test("a lifted row takes a neighbour's place once it passes the middle", () => {
  assert.deepEqual([0, 24, 26, 40].map((dy) => landingIndex(rows, 0, dy)), [0, 0, 1, 1]);
  assert.equal(landingIndex(rows, 0, 130), 1, "the tall row gives way at its own middle");
  assert.equal(landingIndex(rows, 0, 140), 2);
  assert.equal(landingIndex(rows, 0, 900), 3);
  assert.deepEqual([-24, -26, -76, -900].map((dy) => landingIndex(rows, 2, dy)), [2, 1, 0, 0]);
});

test("the others leave a gap as tall as the lifted row", () => {
  assert.deepEqual([0, 1, 2, 3].map((index) => rowShift(rows, 2, 0, index)), [170, 170, 0, 0]);
  assert.deepEqual([0, 1, 2, 3].map((index) => rowShift(rows, 0, 2, index)), [0, -50, -50, 0]);
  assert.equal(gapTop(rows, 2, 0), 0);
  assert.equal(gapTop(rows, 0, 2), 220);
  assert.equal(gapTop(rows, 1, 1), 50);
});
