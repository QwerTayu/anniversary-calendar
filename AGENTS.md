# Anniversary Calendar

記念日を年をまたいで振り返る「万年カレンダー」の PWA。カレンダーは 1/1〜12/31 の 366 日（2/29 を常に含む）だけで、年は持たない。日付をタップすると、過去の年の同じ月日の記念日がまとめて見える。毎朝 9 時台（JST）に当日の記念日をプッシュ通知する。

Next.js 16（App Router・Turbopack）、React 19、Tailwind v4、shadcn/ui、Firebase（Auth・Firestore・Cloud Messaging）。Vercel（Hobby）と Firebase（Spark）の無料枠で動かす。

## コマンド

- `npm run dev`・`npm run build`・`npm run lint`。変更したら `npm run build` と `npm run lint` を通す。
  - `npm run build` は、Admin SDK の環境変数（`.env.local`）がないと、`lib/firebase/admin.ts` の初期化で落ちる（`Service account object must contain a string "project_id" property.`）。コードが壊れたのではない。worktree では、元のリポジトリの `.env.local` をコピーしてよい。
- `npm run test:rules`：Firestore エミュレーターを立てて、`tests/*.test.mjs` を 1 つずつ順に動かす。Java が要る。プロジェクト ID は `demo-` で始まるもので、本番には触れない。アプリのテストはこれだけ。
  - セキュリティルール（`tests/firestore.rules.test.mjs`）、パートナー連携の Admin 側の処理（`tests/partner.test.mjs`）、通知と日付の関数（`tests/notification.test.mjs`・`tests/test-notification.test.mjs`・`tests/date-utils.test.mjs`・`tests/anniversary.test.mjs`・`tests/device.test.mjs`・`tests/milestone.test.mjs`）、通知の許可とトークンのフック（`tests/use-fcm-token.test.mjs`。Firebase を `tests/stubs/firebase.mjs` の作り物にし、本物のフックを動かす）、通知を押したときの Service Worker（`tests/firebase-messaging-sw.test.mjs`。SDK は読み込まず、SW のグローバルを作り物にして動かす）。
  - テストから `lib/` の `.ts` を読むので、テストで使う関数は Node の型の除去で読める書き方にする（型の import は `import type`、`@/` の別名を使わない）。
- `npx firebase deploy --only firestore`：`firestore.rules` と `firestore.indexes.json` を本番に出す。**本番が変わる**ので、打つ前にユーザーに確かめる。
- `node scripts/check-partners.mjs`：本番の `users` から、`partnerId` が相互になっていないものを探す（読むだけ）。`service-account.json` を読む。`--fix` を付けると、見つかった `partnerId` を本番から消す。**本番が変わる**ので、`--fix` は打つ前にユーザーに確かめる。
- `npx tsx scripts/test-send.ts`：全ユーザーの `fcmToken` にテスト通知を送る。ルート直下の `service-account.json` を読む（gitignore 済み）。**本番のユーザーに届く**ので、打つ前にユーザーに確かめる。自分の端末（と連携しているパートナー）だけで試すなら、設定画面の「試しに送る」を使う。
- `npm run dev` も本番の Firebase（Firestore・Auth・FCM）につながる。開発用のプロジェクトはなく、Admin SDK をエミュレーターにつなぐ処理もない。画面で記念日を足す・連携を解除するなどの操作は、本番のデータを書き換える。
- `/api/cron` は `NODE_ENV` が production でないとき（`npm run dev`）は `CRON_SECRET` を確かめない。そのため dev 中に開くと、認証なしで本番の `users`・`memories` を読み、**本番のユーザーに本物の通知が届く**。打つ前にユーザーに確かめる。

## 構成

- `app/page.tsx`：ホーム（今日の記念日と、明日以降の直近の記念日）。`app/calendar`：月カレンダー。`app/settings`：通知とパートナー連携。下部ナビで切り替える。
- `app/api/cron`：Vercel Cron（`vercel.json`、`0 0 * * *` = 9 時台 JST）から呼ばれ、通知を送る。
- `app/api/notify-test`：設定画面の「試しに送る」。ID トークンを確かめ、本人の `users.fcmToken` に、cron と同じ `webpush`（`lib/notification.ts` の `webpushOf`）で送る。FCM がトークンにもう届かないと返したら、そのトークンを消す（スイッチが OFF に戻る）。送る処理は `lib/test-notification.ts`。
  - 連携が相互のパートナーにも、「パートナーが通知を試しました」を送る（`sendPartnerTestNotification`。2026-12-16 にユーザーが決めた。パートナーに共有記念日の通知が届くかを確かめられるように）。パートナーの通知が OFF なら送らない。パートナーに送るのは、画面が `notifyPartner: true` を送ったときだけ。画面は「送り先」に「とパートナー」と出しているとき（`/api/partner` がメールアドレスを返したとき）だけ付ける。表示と送り先をそろえ、パートナーのことを出さない古い画面からは送らないようにするため（2026-12-16 にユーザーが決めた）。パートナーのトークンに届かなくても、パートナーの `users` は書き換えない（本人が ON にし直す）。結果は設定画面の alert に添える。本人に届かなかったとき（`gone`・`failed`）も、パートナーには送る（本人の端末とパートナーの端末は、分けて確かめられるようにする）。パートナーへの送信には回数の制限を付けない（押した回数だけ届く。連携を承認しあった 2 人の間だけなので。2026-12-16 にユーザーが決めた）。
- `app/api/invite`・`accept`・`disconnect`：パートナー連携。`invite` はクライアントから触れない `invitations` を書き、`accept`・`disconnect` は両方の `users` の `partnerId` を書くので、Admin SDK の API にしている。解除の処理は `lib/partner.ts`（Firestore を引数で受け取り、エミュレーターでテストする）。`app/api/partner` は、設定画面に出すパートナーのメールアドレスを返す（相互のときだけ）。
- `hooks/`：Firestore の購読（`useMemories`・`useHomeMemories`）、認証（`useAuth`）、通知の許可とトークン（`useFcmToken`）。
- `lib/firebase/client.ts`（ブラウザ）と `lib/firebase/admin.ts`（サーバー専用、`server-only`）。
- `public/firebase-messaging-sw.js`：FCM の Service Worker。Next のビルドに入らず `process.env` が使えないので、firebaseConfig を直接書いている。Firebase の apiKey は公開してよい値で、守りはセキュリティルールが受け持つ。このファイルは gitignore しない（本番から SW が消える）。

## データモデル（Firestore）

- `memories/{id}`：`userId`・`title`・`detail`・`eventDate`（Timestamp）・`mmdd`（"0425" の形の文字列）・`isShared`・`createdAt`・`updatedAt`。
  - `mmdd` は、年を無視して月日で検索するためのフィールド。Timestamp では「どの年でも 12/12」のクエリが書けないため。保存・更新のたびに `eventDate` から計算し直す。
  - 月のデータは `mmdd >= "mm00"` かつ `<= "mm99"` で取る。月末を計算しなくてよく、課金はヒットした件数なので範囲を広げても変わらない（`mm30` で止めると 31 日が漏れる）。
  - `eventDate` は作成日時ではなく、記念日そのものの年月日。
- `users/{uid}`：`userId`・`displayName`・`email`・`fcmToken`・`fcmDevice`（通知を ON にした端末の `id`・`label`・`enabledAt` と、書いたときの `token`）・`partnerId`・`mainMemoryId`・`notifyDaysBefore`（事前通知の日数の配列）・`createdAt`・`updatedAt`。ログイン時に `ensureUserDocument` が作る。
- `invitations/{code}`：パートナー招待コード（6 文字）。`issuerId`・`expiresAt`（5 分）・`createdAt`。
- セキュリティルールは `firestore.rules`、インデックスは `firestore.indexes.json` で管理する（2026-12 まではコンソールで直接管理していた）。コンソールでは変えず、ファイルを変えてデプロイする。Admin SDK（cron・API）はルールを通らない。
  - `users`：読めるのは自分だけ。パートナーにも読ませない（相手の `fcmToken` を自分の `users` に写すと、「試しに送る」や cron が相手の端末に送ってしまうため）。パートナーのメールアドレスは `/api/partner` が返す。書けるのは自分だけで、`partnerId` はクライアントから変えられない（作るときは空だけ）。消すこともできない。
    - `partnerId` をクライアントから書けたころは、他人の uid を入れるだけで、招待なしにその人の共有記念日とプロフィールを読めた。
    - 消せたころは、消して作り直すと相手の `partnerId` だけが残った。
  - `memories`：読めるのは自分のものと、パートナー（`partnerId` が相互のときだけ）の `isShared == true` のもの。書けるのは自分のものだけ（create・update では `request.resource.data.userId` も自分であることを求める）。
  - `invitations`：クライアントからは読み書きできない（API だけが使う）。`expiresAt` に TTL を付けてあり、期限が過ぎると自動で消える。
- 複合インデックス（`userId` + `mmdd` の範囲 + `orderBy`、`isShared` を足した版など）が要る。新しいクエリで `failed-precondition` になったら、`firestore.indexes.json` に足してデプロイする。
- ルールを変えたら、`tests/firestore.rules.test.mjs` に、拒むべき書き込みと、アプリがふだん行う書き込みの両方のテストを足す。

## 仕様と、その理由

### 日付

- **2/29 は平年でも表示・編集できる。** 万年カレンダーなので、1 年に存在しうる日はすべて出す。
  - **平年は、2/29 の記念日を 3/1 に祝う。** 通知（cron）もホームの「今日の記念日」も 3/1 に出し、事前通知も 3/1 から数える（`lib/anniversary.ts` の `anniversaryMmdds`）。ホームの「あと何日」が `new Date(平年, 1, 29)` を 3/1 に繰り越して数えるのに揃えた（2026-12 にユーザーが決めた。2/28 に前倒ししない）。
  - 平年の 2/29 の曜日は「2/28 の翌日」として出し、`isToday` は常に false にする。`new Date(年, 1, 29)` が 3/1 に繰り越され、3/1 に 2/29 が光るのを防ぐため（`lib/date-utils.ts`）。
  - 2/29 を選んだときは（マス目を押しても URL を通る）、`parseDateParam` が年を 2000（うるう年）として日付を作る（`components/calendar/MonthlyCalendar.tsx`）。平年でも日付を作れるようにするためで、**この `selectedDate` の年は使わない。** 曜日は `weekdayOf`（マス目と見出しで共通）、新しく足す記念日の日付の初期値は `defaultEventDate`（平年の 2/29 はいちばん近い過去のうるう年。2/28 にすると 0228 で保存されるため）を使う（`lib/date-utils.ts`）。
- **曜日は「今年」のもの。** 年は URL に入れない。年を入れるとブックマークが古くなるし、曜日は今年でしか描かないので `new Date()` で足りる。
- URL は `/calendar?month=12&date=12-14`。`date` は、カレンダーの中では `M-d`、ホームのカードでは `MM-dd` で作る（`lib/anniversary.ts` の `calendarLinkForMmdd`）。ホームのカードの URL は、今日の日付ではなく記念日の `mmdd` から作る（平年の 3/1 に「今日」に出る 2/29 の記念日を押したとき、2/29 のモーダルを開くため）。`parseDateParam` は 1〜2 桁のどちらも受けるので、片方に絞らない。月の移動は今年の中で回る（12 月の次は 1 月）。ホームのカードからこの URL に飛ぶとモーダルが開く。
- 日付の計算はタイムゾーンでずれやすい。
  - cron は UTC の時刻に 9 時間足し、`getUTC*` で JST の今日の `mmdd` を出す。サーバーのタイムゾーンに左右されないので、手元（JST）で動かしても同じ日になる。
  - `new Date("yyyy-MM-dd")` は UTC として読まれる。記念日の保存（`MemoryForm` の `new Date(dateStr)`）がこの形で、`useMemories` はそこからローカル時刻で `mmdd` を出す。JST（UTC より進んでいる）では同じ日になるが、UTC より遅れたタイムゾーンでは前の日になる。JST で使う前提で動いている。
  - ホームの直近の記念日（`hooks/useHomeMemories.ts`）では、残りの日数（`daysLeft`）は次に来る日で数え、表示する年（`nextDate`）は記念日そのものの年にしている。両方に次に来る日の年を使っていたため、年が 1 年後に出るバグを出した（v2.0.2）。`nextDate` の年はわざと記念日の年にしているので、「直さない」。
  - このあたりを触ったら、月末・年末・2/29 で確かめる。

### 通知

- 通知は毎朝 1 回だけ。Hobby の Vercel Cron は 1 日 1 回までで、時刻は 1 時間の幅でずれる（`0 0 * * *` は 9:00〜9:59 JST のどこかで動く）。9:00 ちょうどに届かないのはバグではない。ユーザーごとの時刻指定は無料枠ではできない（将来の TODO）。
- **FCM トークンは 1 人 1 つ**（`users.fcmToken`）。別の端末で ON にすると上書きされ、前の端末には届かなくなる。これは仕様なので、複数端末対応に変えない（2026-12-16 に、複数端末ではなく「どの端末で受け取っているかを出す」形にすると決めた）。
  - どの端末で ON にしたかを `users.fcmDevice` に持つ。端末の `id` はその端末の localStorage（`anniversary-calendar:deviceId`）にも置き、`label` は userAgent から作る（`lib/device.ts`）。
  - 設定画面のスイッチは「この端末で受け取っているか」（端末の `id` が同じか、この端末で取ったトークンが同じか）。ほかの端末で受け取っていれば OFF と出し、その端末の名前と日付を添える。
  - `fcmDevice.token` が `fcmToken` と違う記録は古いものとして使わない。端末を記録しない古い画面が `fcmToken` だけを書き換えたとき、前の端末が「この端末」と見て受け取りを取り返さないため。
  - ほかの端末で受け取っているときに ON にすると、切り替えるかを確かめる。確かめは `requestNotificationPermission` の中にあり、設定画面のスイッチと右下の「通知をONにする」（`FcmManager`）の両方で出る。ON にする入口を足したら、この関数を通す。「試しに送る」と事前通知は、どこかの端末で受け取っていれば使える。
  - ほかの端末で受け取っているときは「受け取りをやめる」を出し、確かめてからトークンと `fcmDevice` を消す（`useFcmToken` の `stopReceiving`）。受け取っている端末をなくした・手放したときに、ほかの端末から止められるようにするため。押すまでに別の端末で ON にされていたら消さない。
  - ページを開くたびに `getToken` を呼び、この端末が受け取る端末なのにトークンが Firestore と違えば（7 日ごとに更新される）、保存し直す（`useFcmToken` の `resaveTokenIfNeeded`）。ほかの端末・OFF のときは上書きしない。読んでから書くまでのあいだの OFF や切り替えを上書きしないよう、トランザクションで読み直してから書く。
- 通知の許可は、ページを開いたときではなく、ボタン（`FcmManager`・設定画面のスイッチ）を押したときに求める。自動で求めるとブラウザにブロックされやすいため。
- 設定画面のスイッチの OFF は「サーバーからトークンと `fcmDevice` を消す」こと。ブラウザで一度ブロックした許可はアプリからは戻せない。
- 当日の通知には、自分の記念日と、パートナーが `isShared` にした記念日をまとめる。
- 事前通知：設定画面で「前日・3日前・1週間前」を選べる（`users.notifyDaysBefore`、選べる値は `lib/notification.ts`）。記念日通知が OFF のときは選べない（`fcmToken` がないと cron は何も送らない）。
  - ルールは `notifyDaysBefore` の中身を見ないので、cron は `normalizeDaysBefore` で選べる値だけに絞ってから回す。絞らないと、`[0, 1, 1, 1]` のような配列で同じ通知が何通も届く。
  - 当日・前日などで別々の通知になり、同じ朝に最大 4 通届く。1 通にまとめる案は `PLAN.md`（`/Users/icoca/Documents/personal/anniversary-calendar/PLAN.md`）にある。
- **バックグラウンドの通知は、SW の SDK が表示する。** `notification` を含むメッセージを受けると、SDK が自分で表示したうえで `onBackgroundMessage` も呼ぶ。`onBackgroundMessage` で `showNotification` すると 2 回届く（過去に起きた）。アイコンや押したときの URL は、cron から `webpush`（`notification.icon`・`fcmOptions.link`）で送る。
  - `fcmOptions.link` は HTTPS の URL でないといけない。本番のドメイン（`VERCEL_PROJECT_PRODUCTION_URL`）から作り、ないとき（`npm run dev`）は付けない。
- iOS は、ホーム画面に追加した PWA（iOS 16.4 以上）でしか Web Push を許可できない。
- FCM は Edge では受け取れなかった。通知の確認は Chrome でする。
- タブを開いているあいだは SW ではなく `onMessage`（`useFcmToken`）が受け取り、SDK は表示しないので自分で出す。Android の Chrome は `new Notification` が使えないので、SW の登録から `showNotification` で出す。Firebase は SW を `/firebase-cloud-messaging-push-scope` に登録するので、`navigator.serviceWorker.ready` は終わらない。この scope を指定して `getRegistration` で探す。

### ピン留め（代表記念日）

- `users.mainMemoryId` に 1 つだけ持つ。`memories` に `isPinned` を持たせるより「1 人 1 つ」を守りやすいため。
- 別の記念日と競合したら confirm を出し、キャンセルなら保存しない。
- 未来の日付はピン留めできない（経過日数がマイナスになるため）。止めているのは、フォームの保存（`MemoryForm`）と、日付のモーダルのピンのボタン（`DayDetailModal`）の 2 か所で、どちらも `lib/date-utils.ts` の `isFutureDate` を使う。ピン留めの入口を足したら、そこでも止める。
- ヘッダーには、ピン留めした記念日の当日を 1st として数えた日数を、「101st Day Anniversary」のように序数で出す（`lib/milestone.ts` の `pinnedProgressOf`・`ordinal`）。ピン留めがなければ「Anniversary Calendar」と出す。パートナーの共有記念日もピン留めできる（v2.0）。ピン留めした記念日の読み込みは、ヘッダーとホームで `hooks/usePinnedMemory.ts` を使う。
- **節目の日のお祝い**（2026-12-16 にユーザーが決めた）：ピン留めした記念日の n 周年の日と、100 日ごと（100・200…日目。当日を 1 日目として数える）の日に、ホームのいちばん上にお祝いのカード（`components/home/MilestoneCard.tsx`）を出し、紙吹雪を降らせる。周年と 100 日ごとが重なる日は周年を出す。平年は、2/29 の記念日の周年を 3/1 に祝う（通知と同じ）。
  - 見た目は今の画面の世界観を守る。カードはほかと同じ白で、グラデーション・濃い色の枠・色の塊は使わない（ユーザーが「AI っぽい」と嫌った）。色は赤（`red-600`）で、節目の日だけ、ヘッダーの文字・カードの数字・ハートを赤にする。ヘッダーのアイコンは `Gem` のままにし、絵文字にしない。`Gem` の色も、節目の日でも黒（`text-primary`）のままにする（2026-12-17 にユーザーが決めた）。
  - カードの右下のケーキ（`public/stickers/cake.png`）は、daily-report の挿絵と同じプロンプト（クレヨンのステッカー風。モチーフだけケーキ）で agy に作らせ、外側の白を透かしたもの。
  - カードの縁には、淡い花の枠（`public/stickers/flower-frame.webp`。薔薇・かすみ草・ガーベラ）を敷く（2026-12-17 にユーザーが決めた。余白を埋めるため）。クレヨンで、うんとデフォルメした絵柄・淡いピンクと白とくすんだ緑だけ・中央と右下（ケーキの場所）は空ける、という頼みで agy に描かせ、白を透かしたもの。あくまで添えるだけにし、濃い色の花にしない。
  - カードには、次の節目までの残り（「次の節目 400 日目まで あと 34 日」）を出す（`lib/milestone.ts` の `nextMilestoneOf`。節目の決め方は `pinnedProgressOf` と同じ）。カードの高さは、もとの 1.67 倍ほど（数字は `text-6xl`）。
  - 紙吹雪（`components/home/Confetti.tsx`）は、節目の日にホームを開いているあいだ、ずっと降らせ続ける（2026-12-17 にユーザーが決めた。それまでは、端末ごとにその日はじめて開いたときに 4.5 秒だけ降らせていた）。動きを減らす設定の端末では出さない。

### パートナー連携（v2.0）

- 片方が設定画面で招待コードを発行し（5 分で切れる）、もう片方が入力すると、`accept` がトランザクションで両方の `users.partnerId` を書く。連携済みの人は連携できない。`disconnect` は両方から消す（相手が自分を指していないときは、相手には触らない）。
- `partnerId` を書けるのは `accept`・`disconnect`（Admin SDK）だけ。API は 2 人の `partnerId` を相互に書くが、それだけに頼らず、ルールの「パートナーなら共有記念日を読める」と cron（`lib/partner.ts` の `mutualPartnerOf`）は、相手の `partnerId` も自分を指しているか（相互か）を確かめる。片側だけの `partnerId`（ルールを直す前にクライアントから書けた名残）では、相手の共有記念日を読めず、通知にも入らない。
- `isShared == true` の記念日だけが、相手のカレンダー・ホーム・通知に出る。相手の記念日は編集できず、共有のトグルも出さない。

### UI

- shadcn/ui のシンプルな見た目で、Slate 系に、記念日のドットや通知ボタンはオレンジ。
- 月タブ（`MonthSelector`）は必須の UI で、消さない（過去に 2 回消されて戻した）。
- カレンダー画面は、PC で `max-w-md` で中央に寄せない。横画面ではカレンダーとリストを横に、縦画面では縦に並べる（Tailwind の `landscape:`）。ホームやモーダルは `max-w-md` を使っている。
- 月の切り替えは shadcn の Tabs ではなく、横にスクロールするボタンの列（スマホで使いやすいため）。
- 文言は丁寧でやわらかい日本語（「思い出を振り返りましょう。」）。
- アプリのバージョンは `next.config.ts` が `package.json` の version を `NEXT_PUBLIC_APP_VERSION` として渡し、設定画面に出す。

## コードの書き方

- ESLint の `react-hooks/set-state-in-effect`（useEffect の中で同期的に setState）に引っかからない形で書く。useState の遅延初期化・`useSyncExternalStore`・`setTimeout(0)` で避けてきた。警告も残さない。
- React Compiler は使わない（実験的で、不具合の切り分けが難しくなるため）。
- hydration のずれに注意する。ブラウザだけの値（`Notification.permission` など）はマウント後に読む（`FcmManager` の `isMounted`）。`<body>` の `suppressHydrationWarning` は、拡張機能が属性を足すための対策。
- `<Link>` で Card を囲むときは `className="block"` を付ける（インライン要素になり余白が消える）。
- コメントは日本語。

## 開発の流れ

- ブランチは `develop` で開発し、`develop` から `main` への PR でリリースする。`main` へのマージで Vercel の本番に出る。機能ごとのブランチ（`feat/...`・`chore/...`）を切ったら、`develop` に向けて PR を出す。
- コミットメッセージは gitmoji の絵文字に日本語を続け、間にスペースを入れない（`✨パートナー連携の設定を実装`、`🐛〜を修正`）。よく使うのは ✨ 機能・🐛 バグ・💄 見た目・🔥 削除・⚡️ 改善・📝 ドキュメント・💬 README・🔐 env・🔧 設定・🔒 セキュリティ・✅ テスト・🙈 gitignore。
- リリースは `develop` で `npm version` で上げる（コミットは「2.0.2」だけ。`npm version` が作るタグ `v2.0.2` も一緒に push する）。SemVer で、大きな機能はメジャーを上げる（パートナー連携で 2.0.0）。
  - `main` にマージしたら、`gh release create v2.0.2 --title v2.0.2 --notes-file <変更点>` で GitHub のリリースを作り、変更点を書く。変更点は「〜を実装」「〜の不具合を修正」の形の箇条書きにする。利用者がすること（アイコンを追加し直す、など）があれば添える。
  - 変更点は GitHub のリリースにだけ書く。README の「🏷️ リリース」はリリースへのリンクだけにし、書き足さない（2026-12-16 に移した。v1.0.0〜v2.3.0 のリリースは、README にあった変更点から作った）。
- README は敬体で書く。

## 環境

- 環境変数は `.env.example` を見る。`NEXT_PUBLIC_FIREBASE_*`（クライアント）、`FIREBASE_CLIENT_EMAIL`・`FIREBASE_PRIVATE_KEY`（Admin SDK。`\n` を改行に置き換えて読む）、`CRON_SECRET`（本番では必須。ないと cron が 401 を返して通知が止まる。`.env.example` ではコメントアウトしてある）。
- `NEXT_PUBLIC_FIREBASE_VAPID_KEY` は、Cloud Messaging の「Web プッシュ証明書」の鍵ペアの公開鍵。変えると、今あるトークンはすべて使えなくなる。
- 新しいドメインでデプロイしたら、Firebase Auth の承認済みドメインに足さないとログインできない。
- PWA の manifest は `public/manifest.json`。アイコン（`public/icons/icon-192x192.png`・`icon-512x512.png`）がないと、インストールや通知が動かない。
  - iPhone のホーム画面のアイコンは `app/apple-icon.png`（180×180）。Next がこのファイルから `<link rel="apple-touch-icon">` を出す。ないと、iOS が manifest のアイコンを使わず、名前の頭文字（灰色の「A」）のアイコンになることがあった（v2.2.0 まで）。`icon-512x512.png` の透明なところを白で塗って縮めたもの（iOS は透明なところを黒く塗る）なので、アイコンの絵を変えたら作り直す。
- `.env.local` と `service-account.json` はコミットしない。

## 残っている TODO

あとで検討することの細かい中身は、元のリポジトリのルートの `PLAN.md`（`/Users/icoca/Documents/personal/anniversary-calendar/PLAN.md`。gitignore 済みの手元のメモ）に書く。worktree には写らないので、worktree で作業しているときも、このパスを読み、このパスに書く（worktree に `PLAN.md` を作らない）。

- 通知時刻をユーザーごとに選べるようにする（Vercel Cron の無料枠では足りないので、Cloud Functions への移行などを検討中）。
- ユーザーが増えたら、cron の全ユーザー読み込みと逐次送信を見直す（Fluid compute が有効で、Hobby の関数は 300 秒で切れる）。
- 招待コードから紛らわしい文字（O・I）を外すか（`app/api/invite/route.ts`）。
