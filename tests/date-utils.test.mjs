// lib/date-utils.ts のテスト。`npm run test:rules` で、ほかのテストと一緒に動く
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { format } from "date-fns";
import {
  defaultEventDate,
  generateMonthDays,
  isFutureDate,
  weekdayOf,
} from "../lib/date-utils.ts";

describe("weekdayOf（モーダルの見出しの曜日）", () => {
  test("ふつうの日は、その年の曜日", () => {
    assert.equal(weekdayOf(2026, 12, 14), 1); // 2026-12-14 は月曜
  });

  test("平年の 2/29 は 2/28 の翌日として数える", () => {
    assert.equal(weekdayOf(2026, 2, 28), 6); // 土曜
    assert.equal(weekdayOf(2026, 2, 29), 0); // その翌日の日曜
  });

  test("うるう年の 2/29 は、その年の本当の曜日", () => {
    assert.equal(weekdayOf(2028, 2, 29), 2); // 2028-02-29 は火曜
  });

  test("カレンダーのマス目（generateMonthDays）と同じ曜日になる", () => {
    for (const year of [2026, 2028]) {
      for (const d of generateMonthDays(year, 2)) {
        assert.equal(weekdayOf(year, d.month, d.day), d.weekday, `${year}/2/${d.day}`);
      }
    }
  });

  test("（直す前）2000 年として曜日を出すと、平年のマス目とずれる", () => {
    // URL で 2/29 を開くと selectedDate が 2000-02-29 になり、見出しが 2000 年の曜日（火）になっていた
    assert.equal(new Date(2000, 1, 29).getDay(), 2);
    assert.notEqual(new Date(2000, 1, 29).getDay(), weekdayOf(2026, 2, 29));
  });
});

describe("defaultEventDate（記念日を足すときの日付の初期値）", () => {
  const now = new Date(2026, 11, 14);
  const ymd = (d) => format(d, "yyyy-MM-dd");

  test("ふつうの日は今年", () => {
    assert.equal(ymd(defaultEventDate(12, 14, now)), "2026-12-14");
    assert.equal(ymd(defaultEventDate(1, 1, now)), "2026-01-01");
  });

  test("平年の 2/29 は、いちばん近い過去のうるう年（2000 年ではない）", () => {
    assert.equal(ymd(defaultEventDate(2, 29, now)), "2024-02-29");
    assert.equal(ymd(defaultEventDate(2, 29, new Date(2100, 0, 1))), "2096-02-29"); // 2100 年は平年
  });

  test("うるう年の 2/29 は今年", () => {
    assert.equal(ymd(defaultEventDate(2, 29, new Date(2028, 5, 1))), "2028-02-29");
  });
});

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
