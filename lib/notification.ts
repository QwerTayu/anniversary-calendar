// 事前通知で選べる日数（設定画面と cron で共有する）
export const NOTIFY_DAYS_BEFORE_OPTIONS = [
  { days: 1, label: "前日" },
  { days: 3, label: "3日前" },
  { days: 7, label: "1週間前" },
] as const;

export const NOTIFY_DAYS_BEFORE_VALUES: number[] =
  NOTIFY_DAYS_BEFORE_OPTIONS.map((o) => o.days);

// 通知を押したときに開く URL。FCM は HTTPS の絶対 URL しか受け付けないので、
// 本番のドメイン（Vercel の VERCEL_PROJECT_PRODUCTION_URL）がないとき（npm run dev など）は付けない
export function notificationLink(productionHost: string | undefined) {
  return productionHost ? `https://${productionHost}/` : undefined;
}

// users.notifyDaysBefore を、選べる値だけ・重複なしにそろえる。
// ルールはこのフィールドの中身を見ないので、0 や重複や長い配列が入っていても、同じ通知を何通も送らないようにする
export function normalizeDaysBefore(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  return NOTIFY_DAYS_BEFORE_VALUES.filter((d) => raw.includes(d));
}

