// 設定画面の「試しに送る」。ログインしている本人の users.fcmToken にだけ、試しの通知を送る。
// Firestore と messaging を引数で受け取り、エミュレーターと作り物の messaging でテストする
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import type { Message, WebpushConfig } from "firebase-admin/messaging";

export type TestNotificationResult = "sent" | "noToken" | "gone" | "failed";

type Sender = { send(message: Message): Promise<string> };

// FCM が「このトークンにはもう届かない」と返すときのコード
const GONE_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

export const TEST_NOTIFICATION = {
  title: "試しの通知です🔔",
  body: "この端末に、記念日の通知が届きます。",
};

export async function sendTestNotification(
  db: Firestore,
  messaging: Sender,
  uid: string,
  // cron と同じ形（lib/notification.ts の webpushOf）を、呼ぶ側が渡す
  webpush: WebpushConfig
): Promise<TestNotificationResult> {
  const userRef = db.collection("users").doc(uid);
  const token = (await userRef.get()).data()?.fcmToken as string | undefined;
  if (!token) return "noToken";

  try {
    await messaging.send({
      notification: TEST_NOTIFICATION,
      webpush,
      token,
    });
    return "sent";
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    if (typeof code !== "string" || !GONE_CODES.has(code)) {
      console.error(`Test notification failed for ${uid}:`, error);
      return "failed";
    }
    // 届かないトークンと、その端末の記録を消し、設定画面のスイッチを OFF に戻す。
    // 送っているあいだに別の端末で ON にし直していたら、その新しいトークンは消さない
    await db.runTransaction(async (t) => {
      const current = (await t.get(userRef)).data()?.fcmToken;
      if (current === token) {
        t.update(userRef, {
          fcmToken: FieldValue.delete(),
          fcmDevice: FieldValue.delete(),
        });
      }
    });
    return "gone";
  }
}
