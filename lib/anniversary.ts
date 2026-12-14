// 記念日の日付の決まり。cron（通知）とホームで同じものを使う

const isLeapYear = (year: number) =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

// 記念日のマス（mmdd の日）のモーダルを開く、カレンダーの URL。ホームのカードから飛ぶときに使う。
// 今日の日付で作ると、平年の 3/1 に「今日」に出る 2/29 の記念日が、3/1 のモーダル（その記念日がない）を開いてしまう
export function calendarLinkForMmdd(mmdd: string): string {
  const mm = mmdd.slice(0, 2);
  const dd = mmdd.slice(2, 4);
  return `/calendar?month=${Number(mm)}&date=${mm}-${dd}`;
}

// その日（year/month/day）に祝う記念日の mmdd。平年の 3/1 には 2/29 の記念日も含める。
// ホームの「あと何日」は new Date(平年, 1, 29) が 3/1 に繰り越すので 3/1 として数える。通知と「今日」もそれに揃える
export function anniversaryMmdds(
  year: number,
  month: number,
  day: number
): string[] {
  const mmdd = `${month.toString().padStart(2, "0")}${day
    .toString()
    .padStart(2, "0")}`;
  return mmdd === "0301" && !isLeapYear(year) ? [mmdd, "0229"] : [mmdd];
}
