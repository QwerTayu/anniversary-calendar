// ピン留めした記念日（代表記念日）の節目。ヘッダーとホームのお祝いの表示で使う
// （lib の中で .ts を付けて import すると Next の型検査が通らず、付けないと Node のテストが読めないので、
// lib/anniversary.ts の anniversaryMmdds と同じ決まりをここに書いている）

export type Milestone =
  | { kind: "year"; n: number } // n 周年（月日が同じ日。平年の 3/1 は 2/29 の記念日の周年）
  | { kind: "days"; n: number }; // 記念日の当日を 1 日目として数えた n 日目（100 の倍数）

export type PinnedProgress = {
  dayCount: number; // 記念日の当日を 1 日目として数えた、今日が何日目か
  milestone: Milestone | null;
};

const isLeapYear = (year: number) =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const mmddOf = (date: Date) =>
  `${(date.getMonth() + 1).toString().padStart(2, "0")}${date
    .getDate()
    .toString()
    .padStart(2, "0")}`;

// ローカル時刻の年月日だけで数える（時刻・夏時間に左右されない）
const dayNumber = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;

/**
 * 今日が、記念日から何日目で、節目（n 周年・100 日ごと）に当たるか。
 * 周年と 100 日ごとが同じ日に重なったら、周年を出す。
 */
export function pinnedProgressOf(eventDate: Date, today: Date): PinnedProgress {
  const dayCount = dayNumber(today) - dayNumber(eventDate) + 1;

  const years = today.getFullYear() - eventDate.getFullYear();
  // 平年は、2/29 の記念日を 3/1 に祝う（通知・ホームの「今日」と同じ）
  const todayMmdd = mmddOf(today);
  const eventMmdd = mmddOf(eventDate);
  const isSameMonthDay =
    todayMmdd === eventMmdd ||
    (eventMmdd === "0229" && todayMmdd === "0301" && !isLeapYear(today.getFullYear()));
  if (years >= 1 && isSameMonthDay) {
    return { dayCount, milestone: { kind: "year", n: years } };
  }

  if (dayCount >= 100 && dayCount % 100 === 0) {
    return { dayCount, milestone: { kind: "days", n: dayCount } };
  }

  return { dayCount, milestone: null };
}

/** 序数（1st・2nd・3rd・11th・101st） */
export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

/** ローカル時刻の日付（yyyy-MM-dd）。日付が変わったかを見るのに使う */
export function localDateKey(date: Date): string {
  const mm = (date.getMonth() + 1).toString().padStart(2, "0");
  const dd = date.getDate().toString().padStart(2, "0");
  return `${date.getFullYear()}-${mm}-${dd}`;
}

/**
 * 画面に戻ったときに、日付が変わっていれば数え直す。変わっていなければ null。
 * PWA を開いたまま日付をまたぐと、読み込んだ日の日数・節目のまま残るため
 */
export function recountIfDayChanged(
  eventDate: Date,
  countedOn: string | null,
  now: Date
): { progress: PinnedProgress; today: string } | null {
  const today = localDateKey(now);
  if (today === countedOn) return null;
  return { progress: pinnedProgressOf(eventDate, now), today };
}

export type NextMilestone = {
  milestone: Milestone; // 次に来る節目
  daysLeft: number; // 今日から何日後か
};

// 節目は 100 日ごとか 1 年ごとに来るので、これだけ数えれば必ず見つかる
const SEARCH_DAYS = 400;

const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/**
 * 今日のあとに来る、いちばん近い節目（n 周年・100 日ごと）。
 * 節目の決め方は pinnedProgressOf と同じ（平年の 3/1 の周年、重なった日は周年）
 */
export function nextMilestoneOf(eventDate: Date, today: Date): NextMilestone | null {
  for (let i = 1; i <= SEARCH_DAYS; i++) {
    const { milestone } = pinnedProgressOf(eventDate, addDays(today, i));
    if (milestone) return { milestone, daysLeft: i };
  }
  return null;
}
