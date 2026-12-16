// 設定画面の「試しに送る」。ログインしている本人の users.fcmToken に試しの通知を送り、連携しているパートナーにも知らせる。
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

export type PartnerTestResult = "sent" | "noPartner" | "noToken" | "gone" | "failed";

export const PARTNER_TEST_NOTIFICATION = {
  title: "パートナーが通知を試しました🔔",
  body: "共有された記念日の通知も、この端末に届きます。",
};

/**
 * 「試しに送る」を押した人のパートナーにも、試しの通知を送る。
 * 送るのは partnerId が相互のとき（cron がパートナーの共有記念日を通知に入れるのと同じ条件）だけ。
 * パートナーのトークンが届かなくなっていても、パートナーの users は書き換えない（本人が ON にし直す）
 */
export async function sendPartnerTestNotification(
  db: Firestore,
  messaging: Sender,
  uid: string,
  webpush: WebpushConfig
): Promise<PartnerTestResult> {
  const users = db.collection("users");
  const partnerId = (await users.doc(uid).get()).data()?.partnerId as string | undefined;
  // 自分自身を指す partnerId（ルールを直す前にクライアントから書けた名残）は、パートナーとして扱わない
  if (!partnerId || partnerId === uid) return "noPartner";
  const partner = (await users.doc(partnerId).get()).data();
  if (partner?.partnerId !== uid) return "noPartner";
  const token = partner.fcmToken as string | undefined;
  if (!token) return "noToken";

  try {
    await messaging.send({ notification: PARTNER_TEST_NOTIFICATION, webpush, token });
    return "sent";
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    if (typeof code === "string" && GONE_CODES.has(code)) return "gone";
    console.error(`Partner test notification failed for ${uid}:`, error);
    return "failed";
  }
}

/**
 * 「試しに送る」の本体。本人とパートナーに送り、両方が終わってから両方の結果を返す。
 * パートナーには、画面が「送り先: この端末とパートナー」と出して notifyPartner を付けたときだけ送る
 * （表示と送り先をそろえる。パートナーのことを出さない古い画面からは、パートナーに届かない）。
 * 片方が例外で落ちても、もう片方を待ち、落ちた方は failed にする
 * （先に返すと、パートナーに届いたかが画面から分からず、押し直すとパートナーにもう 1 通届く）
 */
export async function sendTestNotifications(
  db: Firestore,
  messaging: Sender,
  uid: string,
  webpush: WebpushConfig,
  notifyPartner: boolean
): Promise<{ result: TestNotificationResult; partner: PartnerTestResult }> {
  const failed = (who: string) => (error: unknown) => {
    console.error(`Test notification (${who}) error for ${uid}:`, error);
    return "failed" as const;
  };
  const [result, partner] = await Promise.all([
    sendTestNotification(db, messaging, uid, webpush).catch(failed("self")),
    notifyPartner
      ? sendPartnerTestNotification(db, messaging, uid, webpush).catch(failed("partner"))
      : ("noPartner" as const),
  ]);
  return { result, partner };
}
