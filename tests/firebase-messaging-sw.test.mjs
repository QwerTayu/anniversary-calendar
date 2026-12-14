// public/firebase-messaging-sw.js のテスト。Firebase の SDK は読み込まず、SW のグローバル（self・clients）を作り物にして動かす
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import vm from "node:vm";

const source = readFileSync(
  new URL("../public/firebase-messaging-sw.js", import.meta.url),
  "utf8"
);

// SW を読み込み、登録された notificationclick を返す。windows はすでに開いているウィンドウの数
function loadSw({ windows }) {
  const listeners = [];
  const calls = { focus: 0, openWindow: [] };
  const client = { focus: async () => { calls.focus++; return client; } };
  const context = {
    importScripts: () => {},
    console: { log: () => {} },
    firebase: {
      initializeApp: () => {},
      messaging: () => ({ onBackgroundMessage: () => {} }),
    },
    self: {
      addEventListener: (type, fn) => {
        if (type === "notificationclick") listeners.push(fn);
      },
    },
    clients: {
      matchAll: async () => Array.from({ length: windows }, () => client),
      openWindow: async (url) => { calls.openWindow.push(url); return client; },
    },
  };
  vm.runInNewContext(source, context);
  return { listeners, calls };
}

// 通知が押されたイベントを作り、登録されたリスナーに渡す
async function click(listeners, data) {
  const state = { closed: 0, waits: [] };
  const event = {
    notification: { data, close: () => { state.closed++; } },
    waitUntil: (p) => state.waits.push(p),
  };
  for (const fn of listeners) fn(event);
  await Promise.all(state.waits);
  return state;
}

describe("通知を押したとき（アプリを開いているときに自分で出した通知）", () => {
  test("ウィンドウがあれば、通知を閉じてそのウィンドウを前に出す", async () => {
    const { listeners, calls } = loadSw({ windows: 1 });
    assert.equal(listeners.length, 1, "notificationclick のリスナーがない");
    const state = await click(listeners, undefined);
    assert.equal(state.closed, 1);
    assert.equal(calls.focus, 1);
    assert.deepEqual(calls.openWindow, []);
  });

  test("ウィンドウがなければ、アプリ（/）を開く", async () => {
    const { listeners, calls } = loadSw({ windows: 0 });
    const state = await click(listeners, undefined);
    assert.equal(state.closed, 1);
    assert.deepEqual(calls.openWindow, ["/"]);
  });

  test("FCM の通知（data.FCM_MSG あり）は SDK に任せ、ここでは何もしない", async () => {
    const { listeners, calls } = loadSw({ windows: 1 });
    const state = await click(listeners, { FCM_MSG: { notification: {} } });
    assert.equal(state.closed, 0);
    assert.equal(calls.focus, 0);
    assert.deepEqual(calls.openWindow, []);
  });
});
