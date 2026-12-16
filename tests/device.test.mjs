// lib/device.ts（通知を受け取る端末）のテスト。`npm run test:rules` で、ほかのテストと一緒に動く
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  deviceLabelOf,
  notificationStateOf,
  shouldResaveToken,
} from "../lib/device.ts";

const iphone = { id: "iphone", label: "iPhone の Safari", token: "t" };

describe("notificationStateOf", () => {
  test("トークンがなければ OFF", () => {
    assert.deepEqual(notificationStateOf(undefined, iphone, "iphone", "t"), { kind: "off" });
    assert.deepEqual(notificationStateOf("", null, "iphone", null), { kind: "off" });
  });

  test("端末の id が同じなら、この端末（トークンを取る前でも）", () => {
    assert.deepEqual(notificationStateOf("t", iphone, "iphone", null), { kind: "this" });
  });

  test("この端末で取ったトークンが同じなら、この端末（端末を記録する前に ON にしたもの）", () => {
    assert.deepEqual(notificationStateOf("t", undefined, "mac", "t"), { kind: "this" });
  });

  test("どちらも違えば、ほかの端末（別の端末で開いたとき、最初から ON と出さない）", () => {
    assert.deepEqual(notificationStateOf("t", iphone, "mac", "mac-token"), {
      kind: "other",
      device: iphone,
    });
    assert.deepEqual(notificationStateOf("t", undefined, null, null), {
      kind: "other",
      device: null,
    });
  });
});

describe("端末の記録を書かない古い画面が、別の端末でトークンだけを書き換えたとき", () => {
  // fcmDevice は前の端末（iphone）のまま、fcmToken だけが別の端末のものになった形
  const stale = { id: "iphone", label: "iPhone の Safari", token: "iphone-token" };

  test("前の端末で開いても「この端末」と見ない（記録が古いので、端末の名前も出さない）", () => {
    assert.deepEqual(notificationStateOf("mac-token", stale, "iphone", "iphone-token"), {
      kind: "other",
      device: null,
    });
  });

  test("前の端末で開いても、トークンを保存し直さない（別の端末の受け取りを取り返さない）", () => {
    assert.equal(shouldResaveToken("mac-token", stale, "iphone", "iphone-token"), false);
  });
});

describe("shouldResaveToken", () => {
  test("この端末で、トークンが更新されていたら保存し直す", () => {
    assert.equal(shouldResaveToken("old", { ...iphone, token: "old" }, "iphone", "new"), true);
  });

  test("端末の記録がなく、トークンが同じなら、端末を記録するために保存する", () => {
    assert.equal(shouldResaveToken("t", undefined, "iphone", "t"), true);
  });

  test("同じなら保存しない。ほかの端末・OFF なら上書きしない", () => {
    assert.equal(shouldResaveToken("t", iphone, "iphone", "t"), false);
    assert.equal(shouldResaveToken("t", iphone, "mac", "mac-token"), false);
    assert.equal(shouldResaveToken(undefined, undefined, "mac", "mac-token"), false);
  });
});

describe("deviceLabelOf", () => {
  const ua = {
    iphoneSafari:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    iphoneChrome:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1",
    // iPadOS の Safari は Mac と同じ userAgent を名乗る
    ipadOrMacSafari:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
    androidChrome:
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    windowsEdge:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
    macFirefox:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0",
  };

  test("端末とブラウザの名前を作る", () => {
    assert.equal(deviceLabelOf(ua.iphoneSafari, false, 5), "iPhone の Safari");
    assert.equal(deviceLabelOf(ua.iphoneChrome, false, 5), "iPhone の Chrome");
    assert.equal(deviceLabelOf(ua.androidChrome, false, 5), "Android の Chrome");
    assert.equal(deviceLabelOf(ua.windowsEdge, false), "Windows の Edge");
    assert.equal(deviceLabelOf(ua.macFirefox, false), "Mac の Firefox");
  });

  test("Mac の userAgent でも、タッチができれば iPad", () => {
    assert.equal(deviceLabelOf(ua.ipadOrMacSafari, false, 5), "iPad の Safari");
    assert.equal(deviceLabelOf(ua.ipadOrMacSafari, false, 0), "Mac の Safari");
  });

  test("ホーム画面に追加したアプリなら、そう添える", () => {
    assert.equal(
      deviceLabelOf(ua.iphoneSafari, true, 5),
      "iPhone の Safari（ホーム画面のアプリ）"
    );
  });
});
