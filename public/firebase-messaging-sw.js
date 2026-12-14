// public/firebase-messaging-sw.js
importScripts('https://www.gstatic.com/firebasejs/9.22.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/9.22.0/firebase-messaging-compat.js');

/**
 * Firebase Configはgitignoreしなくても良いらしい。
 * このファイルはnextjsのビルドに含まれないため。環境変数を使えない。そのため直書きをします。
 * 参考: https://firebase.google.com/docs/projects/api-keys?hl=ja
 */
const firebaseConfig = {
  apiKey: "AIzaSyAyrYwOuuVcy4g-po8rDN6FWtqyeOgHG38",
  authDomain: "anniversary-calendar-cfeda.firebaseapp.com",
  projectId: "anniversary-calendar-cfeda",
  storageBucket: "anniversary-calendar-cfeda.firebasestorage.app",
  messagingSenderId: "727352393422",
  appId: "1:727352393422:web:b01b989ad6a78e8353da9f"
};

firebase.initializeApp(firebaseConfig);

const messaging = firebase.messaging();

// バックグラウンド通知のハンドリング
// notification を含むメッセージは SDK が自動で表示するので、ここで showNotification すると二重に届く。
// アイコンは cron 側で webpush.notification.icon として送る
messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Received background message ', payload);
});

// 通知を押したとき。FCM の通知（data.FCM_MSG あり）は SDK が fcmOptions.link を開くので任せる。
// アプリを開いているときに useFcmToken が自分で出した通知は SDK が無視するので、ここでアプリを前に出すか開く
self.addEventListener('notificationclick', (event) => {
  if (event.notification.data && event.notification.data.FCM_MSG) return;
  event.notification.close();
  event.waitUntil(
    clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windows) => (windows.length > 0 ? windows[0].focus() : clients.openWindow('/')))
  );
});
