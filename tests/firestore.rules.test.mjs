// Firestore のセキュリティルールのテスト。`npm run test:rules` でエミュレーターを立てて動かす
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";

let testEnv;

// alice と bob はパートナー（/api/accept が両方に partnerId を書いた状態）。carol は無関係
const seed = async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "users/alice"), { userId: "alice", partnerId: "bob" });
    await setDoc(doc(db, "users/bob"), {
      userId: "bob",
      partnerId: "alice",
      email: "bob@example.com",
    });
    await setDoc(doc(db, "users/carol"), { userId: "carol", partnerId: null });
    await setDoc(doc(db, "memories/bobShared"), {
      userId: "bob",
      title: "共有",
      mmdd: "1212",
      isShared: true,
    });
    await setDoc(doc(db, "memories/bobPrivate"), {
      userId: "bob",
      title: "非共有",
      mmdd: "1212",
      isShared: false,
    });
  });
};

const dbAs = (uid) => testEnv.authenticatedContext(uid).firestore();

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: "demo-anniversary-calendar",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await seed();
});

after(async () => {
  await testEnv.cleanup();
});

describe("パートナーの共有", () => {
  test("パートナーは共有の記念日を読める", async () => {
    await assertSucceeds(getDoc(doc(dbAs("alice"), "memories/bobShared")));
  });

  test("パートナーでも共有していない記念日は読めない", async () => {
    await assertFails(getDoc(doc(dbAs("alice"), "memories/bobPrivate")));
  });

  test("パートナーでも相手のプロフィール（fcmToken など）は読めない", async () => {
    // 読めると、相手の fcmToken を自分の users に写し、試しの通知や cron で相手の端末に送れてしまう
    await assertFails(getDoc(doc(dbAs("alice"), "users/bob")));
  });

  test("無関係のユーザーは共有の記念日もプロフィールも読めない", async () => {
    const db = dbAs("carol");
    await assertFails(getDoc(doc(db, "memories/bobShared")));
    await assertFails(getDoc(doc(db, "users/bob")));
  });
});

// useMemories がパートナーの共有記念日を月ごとに取るクエリと同じ形
const partnerMonthQuery = (db, partnerId) =>
  query(
    collection(db, "memories"),
    where("userId", "==", partnerId),
    where("isShared", "==", true),
    where("mmdd", ">=", "1200"),
    where("mmdd", "<=", "1299"),
    orderBy("mmdd", "asc")
  );

describe("partnerId が片側だけのとき（ルールを直す前に書けた名残）は、相手のものを読めない", () => {
  // mallory は自分の partnerId に bob を書いたが、bob は alice と連携している
  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "users/mallory"), {
        userId: "mallory",
        partnerId: "bob",
      });
    });
  });

  test("相手の共有記念日を読めない", async () => {
    const db = dbAs("mallory");
    await assertFails(getDoc(doc(db, "memories/bobShared")));
    await assertFails(getDocs(partnerMonthQuery(db, "bob")));
  });

  test("相手のプロフィール（メールアドレスなど）を読めない", async () => {
    await assertFails(getDoc(doc(dbAs("mallory"), "users/bob")));
  });

  test("相互のパートナーは、アプリと同じクエリで共有記念日を読める", async () => {
    const snap = await assertSucceeds(getDocs(partnerMonthQuery(dbAs("alice"), "bob")));
    assert.deepEqual(snap.docs.map((d) => d.id), ["bobShared"]);
  });
});

describe("partnerId はクライアントから書き換えられない", () => {
  test("自分の partnerId を他人の uid にできない", async () => {
    await assertFails(
      setDoc(doc(dbAs("carol"), "users/carol"), { partnerId: "bob" }, { merge: true })
    );
  });

  test("自分の users ドキュメントを消せない（消して作り直すと片側だけの連携になる）", async () => {
    await assertFails(deleteDoc(doc(dbAs("alice"), "users/alice")));
    await assertFails(deleteDoc(doc(dbAs("carol"), "users/carol")));
  });

  test("ドキュメントがない状態からでも partnerId 付きでは作れない", async () => {
    await assertFails(
      setDoc(doc(dbAs("dave"), "users/dave"), { userId: "dave", partnerId: "bob" })
    );
  });

  test("書き換えに失敗したので、他人の共有記念日は読めないまま", async () => {
    const db = dbAs("carol");
    await setDoc(doc(db, "users/carol"), { partnerId: "bob" }, { merge: true }).catch(
      () => {}
    );
    await assertFails(getDoc(doc(db, "memories/bobShared")));
    await assertFails(getDoc(doc(db, "users/bob")));
  });

  test("パートナーがいる人も、partnerId を別の人に変えられない", async () => {
    await assertFails(
      updateDoc(doc(dbAs("alice"), "users/alice"), { partnerId: "carol" })
    );
  });
});

describe("アプリがふだん行う users の書き込みは通る", () => {
  test("初回ログインで partnerId: null のドキュメントを作れる", async () => {
    await assertSucceeds(
      setDoc(doc(dbAs("dave"), "users/dave"), {
        userId: "dave",
        email: "dave@example.com",
        partnerId: null,
      })
    );
  });

  test("partnerId 以外（fcmToken・mainMemoryId など）は更新できる", async () => {
    const db = dbAs("alice");
    await assertSucceeds(
      setDoc(doc(db, "users/alice"), { fcmToken: "token" }, { merge: true })
    );
    await assertSucceeds(
      updateDoc(doc(db, "users/alice"), { mainMemoryId: "bobShared" })
    );
  });

  test("連携中のユーザーが再ログインしたとき（ensureUserDocument の updateDoc）", async () => {
    await assertSucceeds(
      updateDoc(doc(dbAs("alice"), "users/alice"), {
        userId: "alice",
        displayName: "Alice",
        email: "alice@example.com",
        updatedAt: serverTimestamp(),
      })
    );
  });

  test("通知の OFF とピン留めの解除（deleteField）", async () => {
    const db = dbAs("alice");
    await assertSucceeds(
      updateDoc(doc(db, "users/alice"), {
        fcmToken: deleteField(),
        mainMemoryId: deleteField(),
      })
    );
  });

  test("連携を解除したあと（partnerId のフィールドがない）の更新", async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), "users/alice"), {
        partnerId: deleteField(),
      });
    });
    await assertSucceeds(
      setDoc(doc(dbAs("alice"), "users/alice"), { fcmToken: "t" }, { merge: true })
    );
  });

  test("他人のドキュメントは書けない", async () => {
    await assertFails(
      setDoc(doc(dbAs("carol"), "users/bob"), { fcmToken: "x" }, { merge: true })
    );
  });
});
