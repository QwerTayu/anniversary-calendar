// lib/partner.ts（Admin SDK 側のパートナー連携）のテスト。`npm run test:rules` でエミュレーターを立てて動かす
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import {
  clearOneSidedPartners,
  disconnectPartner,
  findOneSidedPartners,
  mutualPartnerOf,
  partnerEmailOf,
} from "../lib/partner.ts";

const projectId = "demo-anniversary-calendar";
initializeApp({ projectId });
const db = getFirestore();

const users = (data) =>
  Promise.all(
    Object.entries(data).map(([id, d]) => db.doc(`users/${id}`).set(d))
  );
const partnerOf = async (id) => (await db.doc(`users/${id}`).get()).data()?.partnerId;

beforeEach(async () => {
  const res = await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
    { method: "DELETE" }
  );
  assert.ok(res.ok);
});

describe("disconnectPartner", () => {
  test("相互の連携なら、両方の partnerId を消す", async () => {
    await users({ alice: { partnerId: "bob" }, bob: { partnerId: "alice" } });
    await disconnectPartner(db, "bob");
    assert.equal(await partnerOf("alice"), undefined);
    assert.equal(await partnerOf("bob"), undefined);
  });

  test("相手のドキュメントがなくても失敗せず、自分の partnerId を消す", async () => {
    await users({ bob: { partnerId: "alice" } });
    await disconnectPartner(db, "bob");
    assert.equal(await partnerOf("bob"), undefined);
    assert.equal((await db.doc("users/alice").get()).exists, false);
  });

  test("相手が別の人と連携しているときは、相手の partnerId を消さない", async () => {
    await users({
      mallory: { partnerId: "bob" },
      bob: { partnerId: "alice" },
      alice: { partnerId: "bob" },
    });
    await disconnectPartner(db, "mallory");
    assert.equal(await partnerOf("mallory"), undefined);
    assert.equal(await partnerOf("bob"), "alice");
    assert.equal(await partnerOf("alice"), "bob");
  });
});

describe("mutualPartnerOf（cron がパートナーの共有記念日を通知に入れる相手）", () => {
  test("相互のときだけ、相手の uid を返す", () => {
    const partnerOf = mutualPartnerOf([
      ["alice", "bob"],
      ["bob", "alice"],
      ["mallory", "bob"], // 片側だけ（bob は alice と連携している）
      ["eve", "ghost"], // 相手の users がない
      ["carol", null],
      ["dave", undefined],
    ]);
    assert.equal(partnerOf.get("alice"), "bob");
    assert.equal(partnerOf.get("bob"), "alice");
    assert.equal(partnerOf.get("mallory"), undefined);
    assert.equal(partnerOf.get("eve"), undefined);
    assert.equal(partnerOf.get("carol"), undefined);
    assert.equal(partnerOf.get("dave"), undefined);
  });
});

describe("findOneSidedPartners / clearOneSidedPartners", () => {
  test("相互になっていない partnerId だけを見つけて消す", async () => {
    await users({
      alice: { partnerId: "bob" },
      bob: { partnerId: "alice" },
      mallory: { partnerId: "bob" },
      eve: { partnerId: "ghost" },
      carol: { partnerId: null },
      dave: {},
    });

    const found = await findOneSidedPartners(db);
    assert.deepEqual(
      found.sort((a, b) => a.userId.localeCompare(b.userId)),
      [
        { userId: "eve", partnerId: "ghost", partnersPartnerId: "missing" },
        { userId: "mallory", partnerId: "bob", partnersPartnerId: "alice" },
      ]
    );

    await clearOneSidedPartners(db, found);
    assert.equal(await partnerOf("mallory"), undefined);
    assert.equal(await partnerOf("eve"), undefined);
    assert.equal(await partnerOf("alice"), "bob");
    assert.equal(await partnerOf("bob"), "alice");
    assert.deepEqual(await findOneSidedPartners(db), []);
  });
});

describe("partnerEmailOf", () => {
  test("相互のパートナーなら、相手のメールアドレスを返す", async () => {
    await users({
      alice: { partnerId: "bob", email: "alice@example.com" },
      bob: { partnerId: "alice", email: "bob@example.com" },
    });
    assert.equal(await partnerEmailOf(db, "alice"), "bob@example.com");
  });

  test("片側だけの partnerId・相手がいない・未連携なら null", async () => {
    await users({
      mallory: { partnerId: "bob" },
      bob: { partnerId: "alice", email: "bob@example.com" },
      alice: { partnerId: "bob" },
      ghost: { partnerId: "nobody" },
      carol: {},
    });
    assert.equal(await partnerEmailOf(db, "mallory"), null);
    assert.equal(await partnerEmailOf(db, "ghost"), null);
    assert.equal(await partnerEmailOf(db, "carol"), null);
    assert.equal(await partnerEmailOf(db, "nobody"), null);
  });
});
