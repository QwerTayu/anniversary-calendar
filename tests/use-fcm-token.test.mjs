// hooks/useFcmToken.ts の requestNotificationPermission のテスト。`npm run test:rules` で、ほかのテストと一緒に動く。
// Firebase は tests/stubs/firebase.mjs の作り物に差し替え、本物のフックを react-dom/server で一度描いて関数を取り出す
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, describe, test } from "node:test";

const stub = new URL("./stubs/firebase.mjs", import.meta.url).href;
const STUBBED = new Set(["@/lib/firebase/client", "firebase/messaging", "firebase/firestore"]);
registerHooks({
  resolve(specifier, context, next) {
    if (STUBBED.has(specifier)) return { url: stub, shortCircuit: true };
    return next(specifier, context);
  },
});

const React = await import("react");
const { renderToString } = await import("react-dom/server");
const { useFcmToken } = await import("../hooks/useFcmToken.ts");
const { calls } = await import(stub);

let hook;
function Probe() {
  hook = useFcmToken();
  return null;
}
renderToString(React.createElement(Probe)); // SSR なので useEffect は走らない

globalThis.window = globalThis;
Object.defineProperty(globalThis, "navigator", {
  value: { serviceWorker: {} },
  configurable: true,
});
const allowNotifications = (answer) => {
  globalThis.Notification = { permission: "default", requestPermission: async () => answer };
};

beforeEach(() => {
  calls.length = 0;
  delete globalThis.__fcmToken;
  allowNotifications("granted");
});

describe("requestNotificationPermission", () => {
  test("許可されたら、トークンを保存して true を返す", async () => {
    assert.equal(await hook.requestNotificationPermission(), true);
    assert.deepEqual(calls, [["getToken"], ["setDoc", "users/alice", "new-token"]]);
  });

  test("許可を断られたら、何も保存せず false を返す（設定画面はスイッチを戻す）", async () => {
    allowNotifications("denied");
    assert.equal(await hook.requestNotificationPermission(), false);
    assert.deepEqual(calls, []);
  });

  test("通知が使えない（iOS でホーム画面に追加していない）なら、false を返す", async () => {
    delete globalThis.Notification;
    assert.equal(await hook.requestNotificationPermission(), false);
    assert.deepEqual(calls, []);
  });

  test("トークンが取れなかったら、何も保存せず false を返す", async () => {
    globalThis.__fcmToken = "";
    assert.equal(await hook.requestNotificationPermission(), false);
    assert.deepEqual(calls, [["getToken"]]);
  });
});
