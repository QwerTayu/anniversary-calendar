// hooks/useFcmToken.ts のテスト。`npm run test:rules` で、ほかのテストと一緒に動く。
// Firebase は tests/stubs/firebase.mjs の作り物に差し替え、本物のフックを react-dom/server で一度描いて関数を取り出す
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, describe, test } from "node:test";

const stub = new URL("./stubs/firebase.mjs", import.meta.url).href;
const STUBBED = new Set(["@/lib/firebase/client", "firebase/messaging", "firebase/firestore"]);
const ALIASED = { "@/lib/device": new URL("../lib/device.ts", import.meta.url).href };
registerHooks({
  resolve(specifier, context, next) {
    if (STUBBED.has(specifier)) return { url: stub, shortCircuit: true };
    if (ALIASED[specifier]) return { url: ALIASED[specifier], shortCircuit: true };
    return next(specifier, context);
  },
});

const React = await import("react");
const { renderToString } = await import("react-dom/server");
const { useFcmToken, getDeviceId, resaveTokenIfNeeded, stopReceiving } = await import(
  "../hooks/useFcmToken.ts"
);
const { calls } = await import(stub);

let hook;
function Probe() {
  hook = useFcmToken();
  return null;
}
renderToString(React.createElement(Probe)); // SSR なので useEffect は走らない

// ブラウザの作り物（iPhone の Safari。localStorage は Map で持つ）
const storage = new Map();
globalThis.window = globalThis;
globalThis.localStorage = {
  getItem: (k) => storage.get(k) ?? null,
  setItem: (k, v) => storage.set(k, String(v)),
};
Object.defineProperty(globalThis, "navigator", {
  value: {
    serviceWorker: {},
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    maxTouchPoints: 5,
  },
  configurable: true,
});
// confirm の作り物。聞かれた文を残し、globalThis.__confirmAnswer で答える
const confirms = [];
globalThis.confirm = (message) => {
  confirms.push(message);
  return globalThis.__confirmAnswer ?? true;
};
const allowNotifications = (answer) => {
  globalThis.Notification = { permission: "default", requestPermission: async () => answer };
};

beforeEach(() => {
  calls.length = 0;
  confirms.length = 0;
  delete globalThis.__confirmAnswer;
  storage.clear();
  delete globalThis.__fcmToken;
  delete globalThis.__userDoc;
  delete globalThis.__afterRead;
  globalThis.__docVersion = 0;
  allowNotifications("granted");
});

describe("getDeviceId", () => {
  test("初めては作って localStorage に置き、次からは同じ値を返す", () => {
    const id = getDeviceId();
    assert.match(id, /^[0-9a-f-]{36}$/);
    assert.equal(getDeviceId(), id);
    assert.equal(storage.get("anniversary-calendar:deviceId"), id);
  });
});

describe("requestNotificationPermission", () => {
  test("許可されたら、トークンとこの端末（id・名前）を保存して saved を返す", async () => {
    assert.equal(await hook.requestNotificationPermission(), "saved");
    assert.deepEqual(calls, [
      ["getToken"],
      [
        "setDoc",
        "users/alice",
        "new-token",
        { id: getDeviceId(), token: "new-token", label: "iPhone の Safari", enabledAt: "ts" },
      ],
    ]);
  });

  test("ほかの端末で受け取っているなら、切り替えるかを確かめ、やめたら何も保存しない", async () => {
    globalThis.__userDoc = {
      fcmToken: "iphone-token",
      fcmDevice: { id: "iphone-id", token: "iphone-token", label: "iPhone の Safari" },
    };
    globalThis.__confirmAnswer = false;
    assert.equal(await hook.requestNotificationPermission(), "cancelled");
    assert.equal(confirms.length, 1);
    assert.match(confirms[0], /iPhone の Safariで通知を受け取っています。この端末に切り替えますか？/);
    assert.deepEqual(calls, [["getToken"]]);
  });

  test("ほかの端末で受け取っているとき、切り替えると答えたら、この端末で保存する", async () => {
    globalThis.__userDoc = {
      fcmToken: "iphone-token",
      fcmDevice: { id: "iphone-id", token: "iphone-token", label: "iPhone の Safari" },
    };
    assert.equal(await hook.requestNotificationPermission(), "saved");
    assert.equal(confirms.length, 1);
    assert.equal(calls.at(-1)[2], "new-token");
  });

  test("どこでも受け取っていない・この端末で受け取っているなら、確かめない", async () => {
    assert.equal(await hook.requestNotificationPermission(), "saved");
    globalThis.__userDoc = {
      fcmToken: "new-token",
      fcmDevice: { id: getDeviceId(), token: "new-token", label: "iPhone の Safari" },
    };
    assert.equal(await hook.requestNotificationPermission(), "saved");
    assert.equal(confirms.length, 0);
  });

  test("許可を断られたら、何も保存せず failed を返す（設定画面はスイッチを戻す）", async () => {
    allowNotifications("denied");
    assert.equal(await hook.requestNotificationPermission(), "failed");
    assert.deepEqual(calls, []);
  });

  test("通知が使えない（iOS でホーム画面に追加していない）なら、確かめずに failed を返す", async () => {
    globalThis.__userDoc = { fcmToken: "iphone-token" };
    delete globalThis.Notification;
    assert.equal(await hook.requestNotificationPermission(), "failed");
    assert.equal(confirms.length, 0);
    assert.deepEqual(calls, []);
  });

  test("トークンが取れなかったら、何も保存せず failed を返す", async () => {
    globalThis.__fcmToken = "";
    assert.equal(await hook.requestNotificationPermission(), "failed");
    assert.deepEqual(calls, [["getToken"]]);
  });
});

describe("resaveTokenIfNeeded（ページを開いて取ったトークン）", () => {
  test("この端末が受け取る端末で、トークンが更新されていたら保存し直す（ON にした日時は残す）", async () => {
    const id = getDeviceId();
    globalThis.__userDoc = {
      fcmToken: "old-token",
      fcmDevice: { id, token: "old-token", label: "iPhone の Safari", enabledAt: "12/16" },
    };
    await resaveTokenIfNeeded("refreshed-token");
    assert.deepEqual(calls, [
      [
        "setDoc",
        "users/alice",
        "refreshed-token",
        { id, token: "refreshed-token", label: "iPhone の Safari", enabledAt: "12/16" },
      ],
    ]);
  });

  test("読んでから書くまでのあいだに OFF にしたら、トークンを書き戻さない", async () => {
    const id = getDeviceId();
    globalThis.__userDoc = {
      fcmToken: "old-token",
      fcmDevice: { id, token: "old-token", label: "iPhone の Safari" },
    };
    // 保存し直しが読んだ直後に、設定画面で OFF にした
    globalThis.__afterRead = () => {
      globalThis.__userDoc = { email: "alice@example.com" };
      globalThis.__docVersion += 1;
    };
    await resaveTokenIfNeeded("refreshed-token");
    assert.deepEqual(calls, []);
  });

  test("ほかの端末で受け取っているなら、上書きしない", async () => {
    getDeviceId();
    globalThis.__userDoc = {
      fcmToken: "other-token",
      fcmDevice: { id: "other-device", label: "Mac の Chrome" },
    };
    await resaveTokenIfNeeded("my-token");
    assert.deepEqual(calls, []);
  });

  test("通知が OFF なら、保存しない", async () => {
    globalThis.__userDoc = { email: "alice@example.com" };
    await resaveTokenIfNeeded("my-token");
    assert.deepEqual(calls, []);
  });

  test("端末を記録する前に ON にしたトークンと同じなら、この端末として記録する", async () => {
    globalThis.__userDoc = { fcmToken: "my-token" };
    await resaveTokenIfNeeded("my-token");
    assert.deepEqual(calls, [
      [
        "setDoc",
        "users/alice",
        "my-token",
        { id: getDeviceId(), token: "my-token", label: "iPhone の Safari", enabledAt: "ts" },
      ],
    ]);
  });

  test("トークンも端末の記録も同じなら、書かない", async () => {
    const id = getDeviceId();
    globalThis.__userDoc = { fcmToken: "my-token", fcmDevice: { id, token: "my-token", label: "x" } };
    await resaveTokenIfNeeded("my-token");
    assert.deepEqual(calls, []);
  });
});

describe("stopReceiving（ほかの端末で受け取っている通知を、この端末から止める）", () => {
  test("画面で見ていたトークンのままなら、トークンと端末の記録を消して true を返す", async () => {
    globalThis.__userDoc = {
      fcmToken: "iphone-token",
      fcmDevice: { id: "iphone-id", token: "iphone-token", label: "iPhone の Safari" },
    };
    assert.equal(await stopReceiving("iphone-token"), true);
    assert.deepEqual(calls, [
      ["update", "users/alice", { fcmToken: "deleteField", fcmDevice: "deleteField" }],
    ]);
  });

  test("押すまでに別の端末で ON にされていたら（トークンが違えば）、消さずに false を返す", async () => {
    globalThis.__userDoc = { fcmToken: "mac-token" };
    assert.equal(await stopReceiving("iphone-token"), false);
    assert.deepEqual(calls, []);
  });
});
