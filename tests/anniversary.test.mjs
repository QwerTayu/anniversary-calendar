// lib/anniversary.ts のテスト。`npm run test:rules` で、ほかのテストと一緒に動く
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { anniversaryMmdds } from "../lib/anniversary.ts";

describe("anniversaryMmdds（その日に祝う記念日の mmdd）", () => {
  test("ふつうの日は、その日の mmdd だけ", () => {
    assert.deepEqual(anniversaryMmdds(2026, 12, 14), ["1214"]);
    assert.deepEqual(anniversaryMmdds(2027, 1, 1), ["0101"]);
  });

  test("平年の 3/1 は、2/29 の記念日も祝う（ホームの「あと何日」が 3/1 として数えるのと揃える）", () => {
    assert.deepEqual(anniversaryMmdds(2027, 3, 1), ["0301", "0229"]);
    assert.deepEqual(anniversaryMmdds(2100, 3, 1), ["0301", "0229"]); // 2100 年は平年
  });

  test("平年の 2/28 は、2/28 の記念日だけ（2/29 の記念日を前倒しにしない）", () => {
    assert.deepEqual(anniversaryMmdds(2027, 2, 28), ["0228"]);
  });

  test("うるう年は、2/29 は 2/29 に、3/1 は 3/1 の記念日だけ", () => {
    assert.deepEqual(anniversaryMmdds(2028, 2, 29), ["0229"]);
    assert.deepEqual(anniversaryMmdds(2028, 3, 1), ["0301"]);
    assert.deepEqual(anniversaryMmdds(2000, 3, 1), ["0301"]); // 2000 年はうるう年
  });
});
