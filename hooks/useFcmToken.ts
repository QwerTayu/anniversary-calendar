import { useEffect, useState, useSyncExternalStore } from "react";
import { getMessaging, getToken, onMessage } from "firebase/messaging";
import { app, db, auth } from "@/lib/firebase/client";
import {
  deleteField,
  doc,
  getDoc,
  runTransaction,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";
import {
  deviceLabelOf,
  notificationStateOf,
  shouldResaveToken,
} from "@/lib/device";

const permissionSubscribers = new Set<() => void>();

// この端末の id。localStorage に置き、通知を ON にした端末（users.fcmDevice.id）と比べる。
// localStorage が使えないとき（プライベートブラウズなど）は null で、トークンが同じかだけで見分ける
const DEVICE_ID_KEY = "anniversary-calendar:deviceId";
export const getDeviceId = (): string | null => {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
};

// users.fcmDevice に書く、この端末の id と名前と、一緒に書く fcmToken
const currentDevice = (id: string, token: string) => ({
  id,
  token,
  label: deviceLabelOf(
    navigator.userAgent,
    (typeof matchMedia === "function" &&
      matchMedia("(display-mode: standalone)").matches) ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
    navigator.maxTouchPoints ?? 0
  ),
});

// ページを開いて取ったトークンを、この端末が受け取る端末なら保存し直す。
// getToken は 7 日ごとにトークンを更新するので、保存し直さないと Firestore に古いトークンが残る。
// 読んでから書くまでのあいだに OFF にされたり、別の端末で ON にされたりしたら、その操作を上書きしないよう、
// トランザクションで読み直してから決める
export const resaveTokenIfNeeded = async (currentToken: string) => {
  await auth.authStateReady();
  const user = auth.currentUser;
  const id = getDeviceId();
  if (!user || !id) return;
  const userRef = doc(db, "users", user.uid);
  await runTransaction(db, async (transaction) => {
    const data = (await transaction.get(userRef)).data();
    if (!shouldResaveToken(data?.fcmToken, data?.fcmDevice, id, currentToken)) {
      return;
    }
    transaction.set(
      userRef,
      {
        fcmToken: currentToken,
        fcmDevice: {
          ...currentDevice(id, currentToken),
          enabledAt: data?.fcmDevice?.enabledAt ?? serverTimestamp(),
        },
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  });
};

// ほかの端末で受け取っている通知を、この端末から止める（なくした・手放した端末で受け取っているときのため）。
// 画面で見ていたトークン（expectedToken）のままなら、トークンと端末の記録を消して true を返す。
// 押すまでのあいだに別の端末で ON にされていたら、その新しい受け取りは消さずに false を返す
export const stopReceiving = async (expectedToken: string): Promise<boolean> => {
  const user = auth.currentUser;
  if (!user) return false;
  const userRef = doc(db, "users", user.uid);
  return runTransaction(db, async (transaction) => {
    const data = (await transaction.get(userRef)).data();
    if (data?.fcmToken !== expectedToken) return false;
    transaction.update(userRef, {
      fcmToken: deleteField(),
      fcmDevice: deleteField(),
    });
    return true;
  });
};

const canUseNotifications = () =>
  typeof window !== "undefined" && "Notification" in window;

const emitPermissionChange = () => {
  permissionSubscribers.forEach((listener) => listener());
};

const subscribeToPermission = (callback: () => void) => {
  permissionSubscribers.add(callback);

  let detach: (() => void) | undefined;

  if (
    canUseNotifications() &&
    "permissions" in navigator &&
    typeof navigator.permissions.query === "function"
  ) {
    navigator.permissions
      .query({ name: "notifications" as PermissionName })
      .then((status) => {
        const handleChange = () => emitPermissionChange();
        status.addEventListener("change", handleChange);
        detach = () => status.removeEventListener("change", handleChange);
      })
      .catch(() => {
        /* ignore */
      });
  }

  return () => {
    permissionSubscribers.delete(callback);
    detach?.();
  };
};

// Firebase が firebase-messaging-sw.js を登録する scope（SDK の DEFAULT_SW_SCOPE）
const FCM_SW_SCOPE = "/firebase-cloud-messaging-push-scope";

// アプリを開いているときの通知を出す。Android の Chrome は new Notification が使えない（Illegal constructor）ので、
// SW の登録から出す。SW はページ（/）の scope にないので、navigator.serviceWorker.ready は終わらない。scope を指定して探す
const showForegroundNotification = async (
  title: string,
  options: NotificationOptions
) => {
  const registration = await navigator.serviceWorker.getRegistration(
    FCM_SW_SCOPE
  );
  if (registration) {
    await registration.showNotification(title, options);
  } else {
    new Notification(title, options);
  }
};

const getClientPermissionSnapshot = (): NotificationPermission =>
  canUseNotifications() ? Notification.permission : "default";

const getServerPermissionSnapshot = (): NotificationPermission => "default";

export function useFcmToken() {
  const [token, setToken] = useState<string | null>(null);
  const notificationPermission = useSyncExternalStore(
    subscribeToPermission,
    getClientPermissionSnapshot,
    getServerPermissionSnapshot
  );
  const isPermissionResolved =
    typeof window !== "undefined" ? canUseNotifications() : false;

  useEffect(() => {
    if (notificationPermission === "granted") {
      const retrieveToken = async () => {
        try {
          if (typeof window !== "undefined" && "serviceWorker" in navigator) {
            const messaging = getMessaging(app);
            const currentToken = await getToken(messaging, {
              vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
            });
            if (currentToken) {
              setToken(currentToken);
              await resaveTokenIfNeeded(currentToken);
            }
          }
        } catch (error) {
          console.error("Token retrieval error:", error);
        }
      };
      retrieveToken();
    }
  }, [notificationPermission]);

  // 通知許可を求め、トークンを Firestore に保存する（この端末で受け取る）。
  // ほかの端末で受け取っていれば、切り替えるかを確かめる。設定画面のスイッチと、右下の「通知をONにする」（FcmManager）の両方から呼ぶので、確かめもここでする。
  // 保存したら "saved"、確かめでやめたら "cancelled"。
  // 許可されない・通知が使えない（iOS でホーム画面に追加していない）・トークンが取れないときは、投げずに "failed" を返す
  const requestNotificationPermission = async (): Promise<
    "saved" | "cancelled" | "failed"
  > => {
    try {
      if (
        typeof window !== "undefined" &&
        "serviceWorker" in navigator &&
        canUseNotifications()
      ) {
        const messaging = getMessaging(app);
        const permission = await Notification.requestPermission();
        emitPermissionChange();

        if (permission === "granted") {
          const currentToken = await getToken(messaging, {
            vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
          });

          if (currentToken) {
            console.log("🔥 FCM Token:", currentToken);
            setToken(currentToken);

            // Firestoreにトークンを保存する処理
            const user = auth.currentUser;
            if (user) {
              const userRef = doc(db, "users", user.uid);
              const deviceId = getDeviceId();
              const data = (await getDoc(userRef)).data();
              const state = notificationStateOf(
                data?.fcmToken,
                data?.fcmDevice,
                deviceId,
                currentToken
              );
              if (state.kind === "other") {
                const name = state.device?.label ?? "ほかの端末";
                const ok = confirm(
                  `${name}で通知を受け取っています。この端末に切り替えますか？\n（${name}には届かなくなります）`
                );
                if (!ok) return "cancelled";
              }
              await setDoc(
                userRef,
                {
                  fcmToken: currentToken,
                  // どの端末で ON にしたか（設定画面で「この端末か・ほかの端末か」を出す）
                  fcmDevice: {
                    ...currentDevice(
                      deviceId ?? crypto.randomUUID(),
                      currentToken
                    ),
                    enabledAt: serverTimestamp(),
                  },
                  updatedAt: serverTimestamp(),
                },
                { merge: true }
              ); // 他のフィールドがあっても消さないようにmerge
              console.log("✅ Token saved to Firestore!");
              return "saved";
            }
          } else {
            console.log("No registration token available.");
          }
        }
      }
    } catch (error) {
      console.error("An error occurred while retrieving token. ", error);
    }
    return "failed";
  };

  // フォアグラウンド（アプリを開いている時）の通知受信設定
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      const messaging = getMessaging(app);

      const unsubscribe = onMessage(messaging, (payload) => {
        console.log("🌟 フォアグラウンドで通知を受信しました:", payload);

        // フォアグラウンドでは SDK が表示しないので、自分で出す
        if (Notification.permission === "granted") {
          showForegroundNotification(payload.notification?.title || "通知", {
            body: payload.notification?.body,
            icon: "/icons/icon-192x192.png",
          }).catch((error) =>
            console.error("Foreground notification error:", error)
          );
        }
      });

      return () => unsubscribe();
    }
  }, []);

  return {
    token,
    notificationPermission,
    requestNotificationPermission,
    isPermissionResolved,
  };
}
