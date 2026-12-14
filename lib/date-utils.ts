import { getDay, getDate, getMonth, isSameDay, startOfDay } from "date-fns";
import type { CalendarDay } from "@/types";

/**
 * 日付が今日より後か（時刻は見ない）。未来の記念日はピン留めしない
 * （ヘッダーの経過日数がマイナスになるため）
 */
export function isFutureDate(date: Date, now: Date = new Date()): boolean {
  return startOfDay(date) > startOfDay(now);
}

const isLeapYear = (year: number) =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/**
 * その年での曜日（0: 日〜6: 土）。平年の 2/29 は「2/28 の翌日」として数える
 * （new Date(平年, 1, 29) は 3/1 に繰り越されるため）
 */
export function weekdayOf(year: number, month: number, day: number): number {
  if (month === 2 && day === 29 && !isLeapYear(year)) {
    return (getDay(new Date(year, 1, 28)) + 1) % 7;
  }
  return getDay(new Date(year, month - 1, day));
}

/**
 * その日に記念日を新しく足すときの、日付の初期値。ふつうは今年の日付にする。
 * 平年の 2/29 は、いちばん近い過去のうるう年にする（2/28 にすると 0228 で保存されてしまうため）
 */
export function defaultEventDate(
  month: number,
  day: number,
  now: Date = new Date()
): Date {
  let year = now.getFullYear();
  if (month === 2 && day === 29) {
    while (!isLeapYear(year)) year--;
  }
  return new Date(year, month - 1, day);
}

/**
 * 指定された月の日付リストを生成する
 * 2月は常に29日まであるものとして扱う
 */
export function generateMonthDays(year: number, month: number): CalendarDay[] {
  // monthは 1-12 で受け取るが、Date関数は 0-11 なので調整
  const monthIndex = month - 1;
  const days: CalendarDay[] = [];

  // 通常の末日計算（2025年2月なら28日になる）
  const lastDayObj = new Date(year, monthIndex + 1, 0); 
  let daysInMonth = getDate(lastDayObj);

  // 【重要】2月の場合、平年でも29日まで強制的にループさせる
  if (month === 2) {
    daysInMonth = 29;
  }

  for (let d = 1; d <= daysInMonth; d++) {
    // 実際のDateオブジェクトを作成
    // ※ 平年の2/29 を new Date(2025, 1, 29) すると 3/1 になってしまうため調整が必要
    const targetDate = new Date(year, monthIndex, d);
    
    // 平年の2月29日の場合、曜日は「2/28の翌日」として計算する
    if (month === 2 && d === 29 && getMonth(targetDate) !== 1) {
       days.push({
         month: 2,
         day: 29,
         weekday: weekdayOf(year, 2, 29),
         isToday: false, // 平年の今日が2/29になることはない
         dateKey: "0229",
       });
       continue;
    }

    // 通常の日の処理
    // mmdd形式 (例: "0109", "1212")
    const mm = month.toString().padStart(2, '0');
    const dd = d.toString().padStart(2, '0');
    
    days.push({
      month: month,
      day: d,
      weekday: getDay(targetDate),
      isToday: isSameDay(targetDate, new Date()),
      dateKey: `${mm}${dd}`,
    });
  }

  return days;
}

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WEEKDAYS_JA = ["日", "月", "火", "水", "木", "金", "土"];
