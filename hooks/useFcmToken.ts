import { useEffect, useState, useSyncExternalStore } from "react";
import { getMessaging, getToken, onMessage } from "firebase/messaging";
import { app, db, auth } from "@/lib/firebase/client";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";

const permissionSubscribers = new Set<() => void>();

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
            }
          }
        } catch (error) {
          console.error("Token retrieval error:", error);
        }
      };
      retrieveToken();
    }
  }, [notificationPermission]);

  // 通知許可を求め、トークンを Firestore に保存する。保存できたら true を返す。
  // 許可されない・通知が使えない（iOS でホーム画面に追加していない）・トークンが取れないときは、投げずに false を返す
  const requestNotificationPermission = async (): Promise<boolean> => {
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
              await setDoc(
                userRef,
                {
                  fcmToken: currentToken,
                  updatedAt: serverTimestamp(),
                },
                { merge: true }
              ); // 他のフィールドがあっても消さないようにmerge
              console.log("✅ Token saved to Firestore!");
              return true;
            }
          } else {
            console.log("No registration token available.");
          }
        }
      }
    } catch (error) {
      console.error("An error occurred while retrieving token. ", error);
    }
    return false;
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
