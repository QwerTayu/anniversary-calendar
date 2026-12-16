// lib/milestone.ts のテスト。`npm run test:rules` で、ほかのテストと一緒に動く
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { nextMilestoneOf, ordinal, pinnedProgressOf, recountIfDayChanged } from "../lib/milestone.ts";

// ローカル時刻の日付（月は 1 始まり）。時刻をずらしても日数が変わらないことも見る
const d = (y, m, day, h = 0) => new Date(y, m - 1, day, h);

describe("pinnedProgressOf（ピン留めした記念日の節目）", () => {
  test("記念日の当日は 1 日目で、節目ではない", () => {
    assert.deepEqual(pinnedProgressOf(d(2025, 12, 17), d(2025, 12, 17, 23)), {
      dayCount: 1,
      milestone: null,
    });
  });

  test("1 年後の同じ月日は 1 周年（366 日目。ヘッダーの日数と同じ数え方）", () => {
    assert.deepEqual(pinnedProgressOf(d(2025, 12, 17, 21), d(2026, 12, 17, 0)), {
      dayCount: 366,
      milestone: { kind: "year", n: 1 },
    });
  });

  test("2 年後・10 年後も周年", () => {
    assert.deepEqual(pinnedProgressOf(d(2025, 12, 17), d(2027, 12, 17)).milestone, {
      kind: "year",
      n: 2,
    });
    assert.deepEqual(pinnedProgressOf(d(2016, 4, 25), d(2026, 4, 25)).milestone, {
      kind: "year",
      n: 10,
    });
  });

  test("前の日・次の日は周年ではない", () => {
    assert.equal(pinnedProgressOf(d(2025, 12, 17), d(2026, 12, 16)).milestone, null);
    assert.equal(pinnedProgressOf(d(2025, 12, 17), d(2026, 12, 18)).milestone, null);
  });

  test("100 日目・200 日目・500 日目は日数の節目（当日を 1 日目として数える）", () => {
    assert.deepEqual(pinnedProgressOf(d(2025, 12, 17), d(2026, 3, 26)), {
      dayCount: 100,
      milestone: { kind: "days", n: 100 },
    });
    assert.deepEqual(pinnedProgressOf(d(2025, 12, 17), d(2026, 7, 4)).milestone, {
      kind: "days",
      n: 200,
    });
    assert.deepEqual(pinnedProgressOf(d(2025, 12, 17), d(2027, 4, 30)).milestone, {
      kind: "days",
      n: 500,
    });
  });

  test("99 日目・101 日目は節目ではない", () => {
    assert.equal(pinnedProgressOf(d(2025, 12, 17), d(2026, 3, 25)).milestone, null);
    assert.equal(pinnedProgressOf(d(2025, 12, 17), d(2026, 3, 27)).milestone, null);
  });

  test("2/29 の記念日は、平年は 3/1 に周年を祝う（通知・ホームの「今日」と同じ）", () => {
    assert.deepEqual(pinnedProgressOf(d(2024, 2, 29), d(2025, 3, 1)).milestone, {
      kind: "year",
      n: 1,
    });
    assert.equal(pinnedProgressOf(d(2024, 2, 29), d(2025, 2, 28)).milestone, null);
    // うるう年は 2/29 に祝い、3/1 は周年ではない
    assert.deepEqual(pinnedProgressOf(d(2024, 2, 29), d(2028, 2, 29)).milestone, {
      kind: "year",
      n: 4,
    });
    assert.equal(pinnedProgressOf(d(2024, 2, 29), d(2028, 3, 1)).milestone, null);
  });

  test("周年と 100 日ごとが重なる日は、周年を出す", () => {
    // 2000/1/1 から 2010/1/1 は 3654 日後で 3655 日目（重ならない）。重なる日を探して確かめる
    const event = d(2000, 1, 1);
    let found = null;
    for (let y = 2001; y <= 2400 && !found; y++) {
      const today = d(y, 1, 1);
      if (pinnedProgressOf(event, today).dayCount % 100 === 0) found = today;
    }
    assert.ok(found, "重なる日が見つからない");
    assert.equal(pinnedProgressOf(event, found).milestone.kind, "year");
  });
});

describe("ordinal（序数）", () => {
  test("1st・2nd・3rd・4th・11th・12th・13th・21st・101st・111th", () => {
    assert.deepEqual(
      [1, 2, 3, 4, 11, 12, 13, 21, 101, 111].map(ordinal),
      ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "101st", "111th"]
    );
  });
});

describe("recountIfDayChanged（開いたまま日付をまたいだとき）", () => {
  test("12/16 に数えたまま 12/17 の朝に戻ると、1 周年に数え直す", () => {
    assert.deepEqual(recountIfDayChanged(d(2025, 12, 17), "2026-12-16", d(2026, 12, 17, 7)), {
      progress: { dayCount: 366, milestone: { kind: "year", n: 1 } },
      today: "2026-12-17",
    });
  });

  test("同じ日のうちは数え直さない（null）", () => {
    assert.equal(recountIfDayChanged(d(2025, 12, 17), "2026-12-17", d(2026, 12, 17, 23)), null);
  });
});

describe("nextMilestoneOf（次の節目までの残り）", () => {
  test("1 周年（366 日目）の次は 400 日目で、あと 34 日", () => {
    assert.deepEqual(nextMilestoneOf(d(2025, 12, 17), d(2026, 12, 17)), {
      milestone: { kind: "days", n: 400 },
      daysLeft: 34,
    });
  });

  test("100 日目の次は 200 日目で、あと 100 日", () => {
    assert.deepEqual(nextMilestoneOf(d(2025, 12, 17), d(2026, 3, 26)), {
      milestone: { kind: "days", n: 200 },
      daysLeft: 100,
    });
  });

  test("節目の前の日は、あと 1 日", () => {
    assert.deepEqual(nextMilestoneOf(d(2025, 12, 17), d(2026, 3, 25)), {
      milestone: { kind: "days", n: 100 },
      daysLeft: 1,
    });
  });

  test("300 日目の次は、400 日目より先に来る 1 周年", () => {
    assert.deepEqual(nextMilestoneOf(d(2025, 12, 17), d(2026, 10, 12)), {
      milestone: { kind: "year", n: 1 },
      daysLeft: 66,
    });
  });

  test("2/29 の記念日は、平年の 3/1 を次の周年として数える", () => {
    assert.deepEqual(nextMilestoneOf(d(2024, 2, 29), d(2025, 2, 20)), {
      milestone: { kind: "year", n: 1 },
      daysLeft: 9,
    });
  });
});
