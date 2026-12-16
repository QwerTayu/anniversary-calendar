// tests/use-fcm-token.test.mjs で、hooks/useFcmToken.ts が読む Firebase（@/lib/firebase/client・firebase/messaging・firebase/firestore）の作り物。
// 呼ばれたものを globalThis.__firebaseCalls に記録する。本物の Firebase には何も送らない
export const calls = (globalThis.__firebaseCalls ??= []);

// @/lib/firebase/client
export const app = {};
export const db = {};
export const auth = { currentUser: { uid: "alice" } };

// firebase/messaging
export const getMessaging = () => ({});
export const getToken = async () => {
  calls.push(["getToken"]);
  return globalThis.__fcmToken ?? "new-token";
};
export const onMessage = () => () => {};

// firebase/firestore
export const doc = (_db, ...path) => ({ path: path.join("/") });
export const setDoc = async (ref, data) => {
  calls.push(["setDoc", ref.path, data.fcmToken]);
};
export const serverTimestamp = () => "ts";
