// lib/test-notification.ts（設定画面の「試しに送る」）のテスト。`npm run test:rules` でエミュレーターを立てて動かす
// messaging は作り物にし、本物の FCM には送らない
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import {
  PARTNER_TEST_NOTIFICATION,
  TEST_NOTIFICATION,
  sendPartnerTestNotification,
  sendTestNotification,
  sendTestNotifications,
} from "../lib/test-notification.ts";

const projectId = "demo-anniversary-calendar";
initializeApp({ projectId });
const db = getFirestore();

const WEBPUSH = { notification: { icon: "/icons/icon-192x192.png" } };

// 送ったメッセージを記録する messaging。fail を渡すと、その error で失敗する
const fakeMessaging = (fail) => {
  const sent = [];
  return {
    sent,
    async send(message) {
      if (fail) throw fail;
      sent.push(message);
      return "projects/demo/messages/1";
    },
  };
};
const fcmError = (code) => Object.assign(new Error(code), { code });
const tokenOf = async (id) => (await db.doc(`users/${id}`).get()).data()?.fcmToken;

beforeEach(async () => {
  const res = await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
    { method: "DELETE" }
  );
  assert.ok(res.ok);
});

describe("sendTestNotification", () => {
  test("本人のトークンにだけ、cron と同じ webpush で送る", async () => {
    await db.doc("users/alice").set({ fcmToken: "alice-token", partnerId: "bob" });
    await db.doc("users/bob").set({ fcmToken: "bob-token", partnerId: "alice" });
    const messaging = fakeMessaging();

    const result = await sendTestNotification(db, messaging, "alice", WEBPUSH);

    assert.equal(result, "sent");
    assert.deepEqual(messaging.sent, [
      { notification: TEST_NOTIFICATION, webpush: WEBPUSH, token: "alice-token" },
    ]);
  });

  test("トークンがない（通知が OFF）なら送らない", async () => {
    await db.doc("users/alice").set({ email: "a@example.com" });
    const messaging = fakeMessaging();

    assert.equal(await sendTestNotification(db, messaging, "alice", WEBPUSH), "noToken");
    assert.equal(
      await sendTestNotification(db, messaging, "nobody", WEBPUSH),
      "noToken"
    );
    assert.deepEqual(messaging.sent, []);
  });

  test("FCM がもう届かないと返したら、そのトークンと端末の記録を消して gone を返す", async () => {
    await db.doc("users/alice").set({
      fcmToken: "dead-token",
      fcmDevice: { id: "iphone", label: "iPhone の Safari" },
      email: "a@example.com",
    });
    const messaging = fakeMessaging(
      fcmError("messaging/registration-token-not-registered")
    );

    assert.equal(await sendTestNotification(db, messaging, "alice", WEBPUSH), "gone");
    assert.equal(await tokenOf("alice"), undefined);
    // 端末の記録も消す（設定画面に「ほかの端末で受け取っています」と残さない）
    assert.equal((await db.doc("users/alice").get()).data()?.fcmDevice, undefined);
    // ほかのフィールドは残す
    assert.equal(
      (await db.doc("users/alice").get()).data()?.email,
      "a@example.com"
    );
  });

  test("送っているあいだに新しいトークンに替わっていたら、新しい方は消さない", async () => {
    await db.doc("users/alice").set({ fcmToken: "dead-token" });
    const messaging = {
      async send() {
        // 別の端末で ON にし直した
        await db.doc("users/alice").update({ fcmToken: "new-token" });
        throw fcmError("messaging/registration-token-not-registered");
      },
    };

    assert.equal(await sendTestNotification(db, messaging, "alice", WEBPUSH), "gone");
    assert.equal(await tokenOf("alice"), "new-token");
  });

  test("ほかの失敗（FCM の一時的なエラーなど）では、トークンを消さずに failed を返す", async () => {
    await db.doc("users/alice").set({ fcmToken: "alice-token" });
    const messaging = fakeMessaging(fcmError("messaging/internal-error"));

    assert.equal(await sendTestNotification(db, messaging, "alice", WEBPUSH), "failed");
    assert.equal(await tokenOf("alice"), "alice-token");
  });
});

describe("sendPartnerTestNotification（パートナーにも知らせる）", () => {
  test("連携が相互なら、パートナーのトークンに「パートナーが通知を試しました」を送る", async () => {
    await db.doc("users/alice").set({ fcmToken: "alice-token", partnerId: "bob" });
    await db.doc("users/bob").set({ fcmToken: "bob-token", partnerId: "alice" });
    const messaging = fakeMessaging();

    assert.equal(await sendPartnerTestNotification(db, messaging, "alice", WEBPUSH), "sent");
    assert.deepEqual(messaging.sent, [
      { notification: PARTNER_TEST_NOTIFICATION, webpush: WEBPUSH, token: "bob-token" },
    ]);
  });

  test("連携していない・片側だけのときは送らない（noPartner）", async () => {
    await db.doc("users/alice").set({ fcmToken: "alice-token" });
    await db.doc("users/carol").set({ fcmToken: "carol-token", partnerId: "bob" });
    await db.doc("users/bob").set({ fcmToken: "bob-token", partnerId: "dave" });
    const messaging = fakeMessaging();

    assert.equal(await sendPartnerTestNotification(db, messaging, "alice", WEBPUSH), "noPartner");
    assert.equal(await sendPartnerTestNotification(db, messaging, "carol", WEBPUSH), "noPartner");
    assert.deepEqual(messaging.sent, []);
  });

  test("パートナーの通知が OFF なら送らない（noToken）", async () => {
    await db.doc("users/alice").set({ fcmToken: "alice-token", partnerId: "bob" });
    await db.doc("users/bob").set({ partnerId: "alice" });
    const messaging = fakeMessaging();

    assert.equal(await sendPartnerTestNotification(db, messaging, "alice", WEBPUSH), "noToken");
    assert.deepEqual(messaging.sent, []);
  });

  test("パートナーのトークンに届かないときは gone を返し、パートナーの users は書き換えない", async () => {
    await db.doc("users/alice").set({ fcmToken: "alice-token", partnerId: "bob" });
    await db.doc("users/bob").set({ fcmToken: "bob-token", partnerId: "alice" });
    const messaging = fakeMessaging(fcmError("messaging/registration-token-not-registered"));

    assert.equal(await sendPartnerTestNotification(db, messaging, "alice", WEBPUSH), "gone");
    assert.equal(await tokenOf("bob"), "bob-token");
  });

  test("ほかの失敗は failed", async () => {
    await db.doc("users/alice").set({ fcmToken: "alice-token", partnerId: "bob" });
    await db.doc("users/bob").set({ fcmToken: "bob-token", partnerId: "alice" });
    const messaging = fakeMessaging(fcmError("messaging/internal-error"));

    assert.equal(await sendPartnerTestNotification(db, messaging, "alice", WEBPUSH), "failed");
  });
});

test("partnerId が自分自身を指しているときは、パートナーとして扱わず、何も送らない", async () => {
  // ルールを直す前は、クライアントから partnerId に自分の uid を書けた
  await db.doc("users/alice").set({ fcmToken: "alice-token", partnerId: "alice" });
  const sent = [];
  const messaging = { async send(m) { sent.push(m.token); return "id"; } };
  assert.equal(await sendPartnerTestNotification(db, messaging, "alice", WEBPUSH), "noPartner");
  assert.deepEqual(sent, []);
});

describe("sendTestNotifications（本人とパートナーの両方）", () => {
  test("本人の側が例外で落ちても、パートナーへの送信を待ってから、両方の結果を返す", async () => {
    await db.doc("users/alice").set({ fcmToken: "alice-token", partnerId: "bob" });
    await db.doc("users/bob").set({ fcmToken: "bob-token", partnerId: "alice" });
    // 本人のトークンが gone で、消すトランザクションが失敗する Firestore
    const brokenDb = {
      collection: (name) => db.collection(name),
      runTransaction: async () => {
        throw new Error("transaction failed");
      },
    };
    const sent = [];
    const messaging = {
      async send(message) {
        if (message.token === "alice-token") {
          throw fcmError("messaging/registration-token-not-registered");
        }
        await new Promise((r) => setTimeout(r, 50)); // パートナーへの送信は遅れて終わる
        sent.push(message.token);
        return "projects/demo/messages/1";
      },
    };

    const results = await sendTestNotifications(brokenDb, messaging, "alice", WEBPUSH, true);

    assert.deepEqual(results, { result: "failed", partner: "sent" });
    assert.deepEqual(sent, ["bob-token"]);
  });
});

describe("sendTestNotifications の notifyPartner", () => {
  test("notifyPartner が false（古い画面・パートナーを出していない画面）なら、連携していてもパートナーには送らない", async () => {
    await db.doc("users/alice").set({ fcmToken: "alice-token", partnerId: "bob" });
    await db.doc("users/bob").set({ fcmToken: "bob-token", partnerId: "alice" });
    const sent = [];
    const messaging = { async send(m) { sent.push(m.token); return "id"; } };

    const results = await sendTestNotifications(db, messaging, "alice", WEBPUSH, false);

    assert.deepEqual(results, { result: "sent", partner: "noPartner" });
    assert.deepEqual(sent, ["alice-token"]);
  });

  test("notifyPartner が true なら、相互のパートナーにも送る", async () => {
    await db.doc("users/alice").set({ fcmToken: "alice-token", partnerId: "bob" });
    await db.doc("users/bob").set({ fcmToken: "bob-token", partnerId: "alice" });
    const sent = [];
    const messaging = { async send(m) { sent.push(m.token); return "id"; } };

    const results = await sendTestNotifications(db, messaging, "alice", WEBPUSH, true);

    assert.deepEqual(results, { result: "sent", partner: "sent" });
    assert.deepEqual(sent.sort(), ["alice-token", "bob-token"]);
  });
});
