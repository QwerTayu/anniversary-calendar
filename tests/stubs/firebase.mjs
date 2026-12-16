// tests/use-fcm-token.test.mjs で、hooks/useFcmToken.ts が読む Firebase（@/lib/firebase/client・firebase/messaging・firebase/firestore）の作り物。
// 呼ばれたものを globalThis.__firebaseCalls に記録する。本物の Firebase には何も送らない
export const calls = (globalThis.__firebaseCalls ??= []);

// @/lib/firebase/client
export const app = {};
export const db = {};
export const auth = {
  currentUser: { uid: "alice" },
  authStateReady: async () => {},
};

// firebase/messaging
export const getMessaging = () => ({});
export const getToken = async () => {
  calls.push(["getToken"]);
  return globalThis.__fcmToken ?? "new-token";
};
export const onMessage = () => () => {};

// firebase/firestore。users/alice の中身は globalThis.__userDoc に置く。
// globalThis.__afterRead を置くと、最初に読んだ直後に 1 回だけ呼ぶ（読んでから書くまでのあいだの、ほかの書き込みを起こす）。
// ほかの書き込みは globalThis.__docVersion を 1 つ進める。トランザクションは、読んだあとに進んでいたらやり直す（本物と同じ）
const snapshotOf = (ref) => {
  const data = ref.path === "users/alice" ? globalThis.__userDoc : undefined;
  const hook = globalThis.__afterRead;
  globalThis.__afterRead = undefined;
  hook?.();
  return { data: () => data };
};
export const doc = (_db, ...path) => ({ path: path.join("/") });
export const getDoc = async (ref) => snapshotOf(ref);
export const setDoc = async (ref, data) => {
  calls.push(["setDoc", ref.path, data.fcmToken, data.fcmDevice]);
};
export const runTransaction = async (_db, update) => {
  for (let attempt = 0; attempt < 5; attempt++) {
    let readAt = null;
    const writes = [];
    const transaction = {
      get: async (ref) => {
        readAt = globalThis.__docVersion ?? 0;
        return snapshotOf(ref);
      },
      set: (ref, data) => {
        writes.push([ref, data]);
        return transaction;
      },
      update: (ref, data) => {
        writes.push([ref, data, "update"]);
        return transaction;
      },
    };
    const result = await update(transaction);
    if (readAt !== null && readAt !== (globalThis.__docVersion ?? 0)) continue;
    for (const [ref, data, kind] of writes) {
      if (kind === "update") calls.push(["update", ref.path, data]);
      else calls.push(["setDoc", ref.path, data.fcmToken, data.fcmDevice]);
    }
    return result;
  }
  throw new Error("too many retries");
};
export const serverTimestamp = () => "ts";
export const deleteField = () => "deleteField";
