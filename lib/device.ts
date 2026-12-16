// 通知を受け取る端末。FCM トークンは 1 人 1 つ（users.fcmToken）なので、受け取る端末も 1 つ。
// どの端末で ON にしたかを users.fcmDevice に持ち、設定画面で「この端末か・ほかの端末か」を出す。
// テストから読むので、ブラウザの API には触らない（呼ぶ側が値を渡す）

export type FcmDevice = {
  id: string; // 端末ごとに作り、その端末の localStorage にも置く値
  label: string; // 「iPhone の Safari（ホーム画面のアプリ）」など
  token?: string; // この記録を書いたときの fcmToken。fcmToken と違えば、記録は古い
  enabledAt?: { toDate(): Date } | null; // ON にした日時（Firestore の Timestamp）
};

export type NotificationState =
  | { kind: "this" } // この端末で受け取っている
  | { kind: "other"; device: FcmDevice | null } // ほかの端末で受け取っている（device がないのは、端末を記録する前に ON にしたもの）
  | { kind: "off" };

// users の fcmToken・fcmDevice と、この端末の id・トークンから、今の状態を決める。
// 端末の記録がこの端末のもので、記録を書いたときのトークンが今の fcmToken と同じか、
// この端末で取ったトークンが保存されたものと同じなら「この端末」。
// 端末を記録しない古い画面が fcmToken だけを書き換えると、記録は前の端末のまま残るので、
// トークンが合わない記録は古いものとして使わない（前の端末が受け取りを取り返さないように）
export function notificationStateOf(
  fcmToken: unknown,
  fcmDevice: FcmDevice | null | undefined,
  myDeviceId: string | null,
  myToken: string | null
): NotificationState {
  if (typeof fcmToken !== "string" || !fcmToken) return { kind: "off" };
  const device = fcmDevice?.token === fcmToken ? fcmDevice : null;
  if (myDeviceId && device?.id === myDeviceId) return { kind: "this" };
  if (myToken && myToken === fcmToken) return { kind: "this" };
  return { kind: "other", device };
}

// ページを開いて取ったトークンを、Firestore に保存し直すか。
// この端末が受け取る端末で、トークンが更新されていた（または端末の記録がない）ときだけ保存する。
// ほかの端末で受け取っている・OFF のときは、上書きしない（トークンは 1 人 1 つ）
export function shouldResaveToken(
  fcmToken: unknown,
  fcmDevice: FcmDevice | null | undefined,
  myDeviceId: string,
  myToken: string
): boolean {
  const state = notificationStateOf(fcmToken, fcmDevice, myDeviceId, myToken);
  if (state.kind !== "this") return false;
  return (
    fcmToken !== myToken ||
    fcmDevice?.id !== myDeviceId ||
    fcmDevice?.token !== myToken
  );
}

// ブラウザの userAgent から、端末の名前を作る。standalone はホーム画面に追加したアプリで開いているか。
// iPad の Safari は Mac と同じ userAgent を名乗るので、タッチの点の数（navigator.maxTouchPoints）で見分ける
export function deviceLabelOf(
  userAgent: string,
  standalone: boolean,
  maxTouchPoints = 0
): string {
  const ua = userAgent;
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Macintosh|Mac OS X/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows"
            : /CrOS/.test(ua)
              ? "Chromebook"
              : /Linux/.test(ua)
                ? "Linux"
                : "端末";
  // Edge・Firefox・Chrome も userAgent に Safari を含むので、先に見る
  const browser = /Edg(e|A|iOS)?\//.test(ua)
    ? "Edge"
    : /Firefox|FxiOS/.test(ua)
      ? "Firefox"
      : /Chrome|CriOS/.test(ua)
        ? "Chrome"
        : /Safari/.test(ua)
          ? "Safari"
          : null;
  const name = browser ? `${os} の ${browser}` : os;
  return standalone ? `${name}（ホーム画面のアプリ）` : name;
}
