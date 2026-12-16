// lib/notification.ts のテスト。`npm run test:rules` で、ほかのテストと一緒に動く
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  normalizeDaysBefore,
  notificationLink,
  webpushOf,
} from "../lib/notification.ts";

describe("notificationLink", () => {
  test("本番のドメインから HTTPS の URL を作る（FCM は HTTPS しか受け付けない）", () => {
    assert.equal(
      notificationLink("anniversary-calendar.vercel.app"),
      "https://anniversary-calendar.vercel.app/"
    );
  });

  test("本番のドメインがないとき（npm run dev など）は付けない", () => {
    assert.equal(notificationLink(undefined), undefined);
    assert.equal(notificationLink(""), undefined);
  });
});

describe("normalizeDaysBefore", () => {
  test("選べる値（1・3・7）はそのまま、小さい順に返す", () => {
    assert.deepEqual(normalizeDaysBefore([7, 1, 3]), [1, 3, 7]);
  });

  test("0 や重複を除く（当日の通知が 2 通になったり、同じ日の通知が何通も届いたりしないように）", () => {
    assert.deepEqual(normalizeDaysBefore([0, 1, 1, 1]), [1]);
  });

  test("長い配列でも、選べる値の数までに収まる", () => {
    assert.deepEqual(normalizeDaysBefore([0, ...Array(5000).fill(1), 3]), [1, 3]);
  });

  test("選べない値・数でない値・配列でないものは無視する", () => {
    assert.deepEqual(normalizeDaysBefore([2, -1, "1", null, 30]), []);
    assert.deepEqual(normalizeDaysBefore("1,3"), []);
    assert.deepEqual(normalizeDaysBefore(undefined), []);
  });
});

describe("webpushOf", () => {
  test("アイコンと、押したときに開く URL を付ける", () => {
    assert.deepEqual(webpushOf("https://example.com/"), {
      notification: { icon: "/icons/icon-192x192.png" },
      fcmOptions: { link: "https://example.com/" },
    });
  });

  test("URL がないときは fcmOptions を付けない（FCM は HTTPS でない link を拒む）", () => {
    assert.deepEqual(webpushOf(undefined), {
      notification: { icon: "/icons/icon-192x192.png" },
    });
  });
});
