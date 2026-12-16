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

// firebase/firestore。users/alice の中身は globalThis.__userDoc に置く
export const doc = (_db, ...path) => ({ path: path.join("/") });
export const getDoc = async (ref) => ({
  data: () => (ref.path === "users/alice" ? globalThis.__userDoc : undefined),
});
export const setDoc = async (ref, data) => {
  calls.push(["setDoc", ref.path, data.fcmToken, data.fcmDevice]);
};
export const serverTimestamp = () => "ts";
