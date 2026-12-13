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
