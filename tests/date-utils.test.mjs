// lib/date-utils.ts のテスト。`npm run test:rules` で、ほかのテストと一緒に動く
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { isFutureDate } from "../lib/date-utils.ts";

describe("isFutureDate（未来の記念日はピン留めしない）", () => {
  const now = new Date(2026, 11, 14, 15, 30); // 2026-12-14 15:30

  test("明日以降は未来", () => {
    assert.equal(isFutureDate(new Date(2026, 11, 15), now), true);
    assert.equal(isFutureDate(new Date(2027, 0, 1), now), true);
  });

  test("今日は、時刻が今より後でも未来ではない", () => {
    assert.equal(isFutureDate(new Date(2026, 11, 14, 23, 59), now), false);
    assert.equal(isFutureDate(new Date(2026, 11, 14), now), false);
  });

  test("昨日以前は未来ではない", () => {
    assert.equal(isFutureDate(new Date(2026, 11, 13), now), false);
    assert.equal(isFutureDate(new Date(2020, 1, 29), now), false);
  });
});
