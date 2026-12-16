// パートナー連携の Admin SDK 側の処理。API とスクリプトとテストから使うので、Firestore は引数で受け取る
import { FieldValue, type Firestore } from "firebase-admin/firestore";

// 連携を解除する。相手の partnerId は、相手が自分を指しているときだけ消す
// （片側だけの partnerId のとき、相手のドキュメントがない・相手が別の人と連携している、がありうるため）
export async function disconnectPartner(db: Firestore, myId: string) {
  await db.runTransaction(async (t) => {
    const meRef = db.collection("users").doc(myId);
    const meDoc = await t.get(meRef);
    const partnerId = meDoc.data()?.partnerId as string | undefined;

    // トランザクションでは、読み取りを書き込みより先にする
    const partnerRef = partnerId
      ? db.collection("users").doc(partnerId)
      : undefined;
    const partnerDoc = partnerRef ? await t.get(partnerRef) : undefined;

    t.update(meRef, { partnerId: FieldValue.delete() });
    if (partnerRef && partnerDoc?.data()?.partnerId === myId) {
      t.update(partnerRef, { partnerId: FieldValue.delete() });
    }
  });
}

// 設定画面に出す、パートナーのメールアドレス。partnerId が相互のときだけ返す。
// パートナーの users はルールで読めない（fcmToken を写されると、相手の端末に通知を送れてしまう）ので、API から返す
export async function partnerEmailOf(db: Firestore, myId: string): Promise<string | null> {
  const users = db.collection("users");
  const partnerId = (await users.doc(myId).get()).data()?.partnerId as string | undefined;
  if (!partnerId) return null;
  const partner = (await users.doc(partnerId).get()).data();
  if (partner?.partnerId !== myId) return null;
  return typeof partner.email === "string" ? partner.email : null;
}

// uid → パートナーの uid（[uid, partnerId] の一覧から、partnerId が相互のものだけ）。
// cron は Admin SDK でルールを通らないので、ルールと同じく相互のときだけパートナーの共有記念日を通知に入れる
export function mutualPartnerOf(
  users: Iterable<[string, string | null | undefined]>
): Map<string, string> {
  const partnerOf = new Map(users);
  const result = new Map<string, string>();
  for (const [uid, partnerId] of partnerOf) {
    if (partnerId && partnerOf.get(partnerId) === uid) result.set(uid, partnerId);
  }
  return result;
}

export type OneSidedPartner = {
  userId: string;
  partnerId: string;
  // 相手側の partnerId（相手のドキュメントがなければ "missing"）
  partnersPartnerId: string | null | "missing";
};

// partnerId が相互になっていない（A は B を指すが、B は A を指さない）ユーザーを探す
export async function findOneSidedPartners(
  db: Firestore
): Promise<OneSidedPartner[]> {
  const snap = await db.collection("users").get();
  const partnerOf = new Map<string, string | null>();
  snap.forEach((d) => partnerOf.set(d.id, d.data().partnerId ?? null));

  const result: OneSidedPartner[] = [];
  for (const [userId, partnerId] of partnerOf) {
    if (!partnerId) continue;
    const partnersPartnerId = partnerOf.has(partnerId)
      ? partnerOf.get(partnerId)!
      : "missing";
    if (partnersPartnerId !== userId) {
      result.push({ userId, partnerId, partnersPartnerId });
    }
  }
  return result;
}

// 片側だけの partnerId を消す
export async function clearOneSidedPartners(
  db: Firestore,
  targets: OneSidedPartner[]
) {
  const batch = db.batch();
  for (const { userId } of targets) {
    batch.update(db.collection("users").doc(userId), {
      partnerId: FieldValue.delete(),
    });
  }
  await batch.commit();
}
