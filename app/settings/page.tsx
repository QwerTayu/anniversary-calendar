"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  LogOut,
  Bell,
  Info,
  ShieldCheck,
  Link as LinkIcon,
  Unlink,
} from "lucide-react";
import {
  doc,
  setDoc,
  updateDoc,
  deleteField,
  onSnapshot,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  getDeviceId,
  stopReceiving,
  useFcmToken,
} from "@/hooks/useFcmToken";
import { NOTIFY_DAYS_BEFORE_OPTIONS } from "@/lib/notification";
import { notificationStateOf, type FcmDevice } from "@/lib/device";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";

// パートナーのメールアドレス。パートナーの users はルールで読めないので、API から受け取る
const fetchPartnerEmail = async (): Promise<string | null> => {
  try {
    const token = await auth.currentUser?.getIdToken();
    const res = await fetch("/api/partner", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const { email } = await res.json();
    return typeof email === "string" ? email : null;
  } catch (error) {
    console.error("Partner email error:", error);
    return null;
  }
};

// 通知を受け取っている端末の説明（「iPhone の Safari（12/16 にONにしました）」）
const describeDevice = (device: FcmDevice | null) => {
  if (!device) return "ほかの端末";
  const at = device.enabledAt?.toDate?.();
  return at
    ? `${device.label}（${at.getMonth() + 1}/${at.getDate()} にONにしました）`
    : device.label;
};

// この端末の id は変わらないので、購読するものはない
const subscribeNothing = () => () => {};

export default function SettingsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const { token: myToken, requestNotificationPermission } = useFcmToken();
  // この端末の id（localStorage）。サーバーでは読めないので、マウントしてから読む
  const myDeviceId = useSyncExternalStore(
    subscribeNothing,
    getDeviceId,
    () => null
  );

  const [fcmToken, setFcmToken] = useState<string | null>(null);
  const [fcmDevice, setFcmDevice] = useState<FcmDevice | null>(null);
  // スイッチを押してから保存が終わるまで、押した向きを出す
  const [pendingChecked, setPendingChecked] = useState<boolean | null>(null);
  const [notifyDaysBefore, setNotifyDaysBefore] = useState<number[]>([]);
  const [isSettingsLoading, setIsSettingsLoading] = useState(true);
  const [isNotifSaving, setIsNotifSaving] = useState(false);
  const [isTestSending, setIsTestSending] = useState(false);
  const [partnerId, setPartnerId] = useState<string | null>(null);
  const [partnerEmail, setPartnerEmail] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState("");
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [issuedExpires, setIssuedExpires] = useState<string | null>(null);
  const [pairingLoading, setPairingLoading] = useState(false);
  const [expiresCountdown, setExpiresCountdown] = useState<string | null>(null);

  // 未ログインならリダイレクト
  useEffect(() => {
    if (!loading && !user) {
      router.push("/login");
    }
  }, [user, loading, router]);

  // Firestoreの通知設定状態（トークンがあるか）を監視
  useEffect(() => {
    if (!user) return;

    const userRef = doc(db, "users", user.uid);
    // メールアドレスを取りに行っている（取った）パートナー。連携が変わったら、古い答えは捨てる
    let emailFor: string | null = null;
    const unsubscribe = onSnapshot(userRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        // 通知を受け取る端末（トークンは 1 人 1 つ）。この端末かどうかは notificationStateOf で決める
        setFcmToken(typeof data.fcmToken === "string" ? data.fcmToken : null);
        setFcmDevice((data.fcmDevice as FcmDevice | undefined) ?? null);
        setNotifyDaysBefore(
          Array.isArray(data.notifyDaysBefore) ? data.notifyDaysBefore : []
        );
        const pid = data.partnerId || null;
        setPartnerId(pid);

        if (pid !== emailFor) {
          emailFor = pid;
          setPartnerEmail(null);
          if (pid) {
            fetchPartnerEmail().then((email) => {
              if (emailFor === pid) setPartnerEmail(email);
            });
          }
        }
      }
      setIsSettingsLoading(false);
    });

    return () => unsubscribe();
  }, [user]);

  const notifState = notificationStateOf(fcmToken, fcmDevice, myDeviceId, myToken);
  // スイッチは「この端末で受け取っているか」。ほかの端末で受け取っていれば OFF と出す
  const isThisDevice = notifState.kind === "this";
  // どこかの端末で受け取っているか（事前通知と「試しに送る」はアカウントの設定なので、これで決める）
  const hasReceiver = notifState.kind !== "off";
  const otherDevice =
    notifState.kind === "other" ? describeDevice(notifState.device) : null;

  // 通知スイッチの切替ハンドラ
  const handleNotificationToggle = async (checked: boolean) => {
    if (!user) return;
    if (isNotifSaving) return;

    setPendingChecked(checked);
    setIsNotifSaving(true);

    try {
      if (checked) {
        // ONにする: 許可を求めてトークンを取得・保存
        // (useFcmToken内のロジックでFirestoreへの保存まで行われます)
        // ほかの端末で受け取っていれば、切り替えるかを requestNotificationPermission が確かめる
        const result = await requestNotificationPermission();
        if (result === "failed") {
          // 許可されなかったなどでトークンを保存できなかった（スイッチは保存されている状態に戻る）
          alert(
            "通知をONにできませんでした。ブラウザで通知を許可しているか確かめてください。iPhone では、ホーム画面に追加したアプリから使えます。"
          );
        }
      } else {
        // OFFにする: Firestoreからトークンと端末の記録を削除する（この端末で受け取っているときだけ押せる）
        const userRef = doc(db, "users", user.uid);
        await updateDoc(userRef, {
          fcmToken: deleteField(),
          fcmDevice: deleteField(),
        });
      }
    } catch (error) {
      console.error("Notification toggle error:", error);
      alert("設定の変更に失敗しました。");
    } finally {
      // 失敗したときも、スイッチは保存されている状態に戻る
      setPendingChecked(null);
      setIsNotifSaving(false);
    }
  };

  // ほかの端末で受け取っている通知を止める（なくした・手放した端末で受け取っているとき、この端末から止められるように）
  const handleStopOtherDevice = async () => {
    if (!user || !fcmToken || notifState.kind !== "other") return;
    const name = notifState.device?.label ?? "ほかの端末";
    if (!confirm(`${name}で受け取っている通知を止めますか？`)) return;
    setIsNotifSaving(true);
    try {
      const stopped = await stopReceiving(fcmToken);
      if (!stopped) {
        alert("通知を受け取る端末が変わっていたため、止めませんでした。");
      }
    } catch (error) {
      console.error("Stop receiving error:", error);
      alert("設定の変更に失敗しました。");
    } finally {
      setIsNotifSaving(false);
    }
  };

  // 事前通知の切替ハンドラ
  const handleDaysBeforeToggle = async (days: number, checked: boolean) => {
    if (!user) return;
    const prev = notifyDaysBefore;
    const next = checked
      ? [...new Set([...prev, days])].sort((a, b) => a - b)
      : prev.filter((d) => d !== days);
    setNotifyDaysBefore(next);

    try {
      await setDoc(
        doc(db, "users", user.uid),
        { notifyDaysBefore: next },
        { merge: true }
      );
    } catch (error) {
      console.error("Days-before toggle error:", error);
      setNotifyDaysBefore(prev); // 失敗時は戻す
      alert("設定の変更に失敗しました。");
    }
  };

  // ログアウト処理
  const handleLogout = async () => {
    if (confirm("ログアウトしますか？")) {
      await auth.signOut();
      router.push("/login");
    }
  };

  const getIdToken = async () => auth.currentUser?.getIdToken();

  // 試しの通知を、自分の端末（最後に通知を ON にした端末）に送る。連携しているパートナーにも知らせる
  const handleTestNotification = async () => {
    if (!user || isTestSending) return;
    setIsTestSending(true);
    try {
      const token = await getIdToken();
      const res = await fetch("/api/notify-test", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        // 「送り先」に「とパートナー」と出しているときだけ、パートナーにも送る
        body: JSON.stringify({ notifyPartner: Boolean(partnerEmail) }),
      });
      const { result, partner } = await res
        .json()
        .catch(() => ({ result: "failed", partner: "noPartner" }));
      let message: string;
      if (result === "sent") {
        message = "試しの通知を送りました。届くまで少しかかることがあります。";
      } else if (result === "noToken") {
        message = "通知がOFFになっています。記念日通知をONにしてください。";
      } else if (result === "gone") {
        // サーバーがトークンを消したので、スイッチは OFF に戻る
        message =
          "通知を受け取る端末に届かなくなっていました。通知を受け取りたい端末で、記念日通知をもう一度ONにしてください。";
      } else {
        message =
          "試しの通知を送れませんでした。少したってから、もう一度お試しください。";
      }
      // パートナーと連携しているときは、パートナーに送れたかも添える
      const partnerMessage: Record<string, string> = {
        // 本人に届かなかったときも、パートナーには送る（2026-12-16 にユーザーが決めた）
        sent: `パートナー${result === "sent" ? "にも" : "には"}「パートナーが通知を試しました」と送りました。`,
        noToken: "パートナーは通知をOFFにしているため、パートナーには送っていません。",
        // パートナーの users は書き換えないので、パートナーの画面のスイッチは ON のまま
        gone: "パートナーの端末には届かなくなっていました。パートナーに、記念日通知をいったんOFFにしてから、もう一度ONにしてもらってください。",
        failed: "パートナーには送れませんでした。",
      };
      alert(partnerMessage[partner] ? `${message}\n${partnerMessage[partner]}` : message);
    } catch (error) {
      console.error("Test notification error:", error);
      alert(
        "試しの通知を送れませんでした。少したってから、もう一度お試しください。"
      );
    } finally {
      setIsTestSending(false);
    }
  };

  const handleIssueInvite = async () => {
    if (!user) return;
    setPairingLoading(true);
    try {
      const token = await getIdToken();
      const res = await fetch("/api/invite", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "発行に失敗");
      setIssuedCode(json.code);
      setIssuedExpires(json.expiresAt);
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : "招待コードの発行に失敗しました";
      alert(msg);
    } finally {
      setPairingLoading(false);
    }
  };

  const handleAcceptInvite = async () => {
    if (!user || !inviteCode.trim()) return;
    setPairingLoading(true);
    try {
      const token = await getIdToken();
      const res = await fetch("/api/accept", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ code: inviteCode.trim().toUpperCase() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "連携に失敗");
      setInviteCode("");
      setIssuedCode(null);
      setIssuedExpires(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e ?? "");
      if (msg === "Already paired") {
        alert("既に他のユーザーと連携しています");
      } else if (msg === "Invalid issuer") {
        alert("無効な招待コードです");
      } else if (msg === "Code expired") {
        alert("招待コードの期限が切れています");
      } else {
        alert(msg || "招待コードが無効か期限切れです");
      }
    } finally {
      setPairingLoading(false);
    }
  };

  const handleDisconnect = async () => {
    if (!user) return;
    if (!confirm("パートナー連携を解除する？")) return;
    setPairingLoading(true);
    try {
      const token = await getIdToken();
      const res = await fetch("/api/disconnect", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "解除に失敗");
      setIssuedCode(null);
      setIssuedExpires(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "解除に失敗しました";
      alert(msg);
    } finally {
      setPairingLoading(false);
    }
  };

  useEffect(() => {
    if (!issuedExpires) {
      setExpiresCountdown(null);
      return;
    }
    const update = () => {
      const diff = new Date(issuedExpires).getTime() - Date.now();
      if (diff <= 0) {
        setExpiresCountdown("期限切れ");
        return;
      }
      const mins = Math.floor(diff / 60000);
      const secs = Math.floor((diff % 60000) / 1000)
        .toString()
        .padStart(2, "0");
      setExpiresCountdown(`${mins}分${secs}秒`);
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [issuedExpires]);

  if (loading || !user) return null;

  return (
    <div className="min-h-screen bg-slate-50 p-4 space-y-6">
      <h1 className="text-2xl font-bold">設定</h1>

      {/* 1. 通知設定 */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-primary" />
            <CardTitle className="text-lg">通知設定</CardTitle>
          </div>
          <CardDescription>毎朝9時に記念日をお知らせします</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between py-2">
            <div className="space-y-0.5">
              <Label htmlFor="notif-toggle" className="text-base">
                記念日通知
              </Label>
              <p className="text-xs text-muted-foreground">
                {isThisDevice
                  ? "この端末で受け取っています"
                  : otherDevice
                    ? "ほかの端末で受け取っています"
                    : "現在はOFFになっています"}
              </p>
              {otherDevice && (
                <p className="text-xs text-muted-foreground">{otherDevice}</p>
              )}
              {otherDevice && (
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto p-0 text-xs"
                  onClick={handleStopOtherDevice}
                  disabled={isNotifSaving}
                >
                  受け取りをやめる
                </Button>
              )}
            </div>

            {isSettingsLoading ? (
              <div className="h-6 w-10 bg-slate-200 rounded animate-pulse" />
            ) : (
              <div className="flex items-center gap-2">
                {isNotifSaving && (
                  <div
                    className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700"
                    aria-label="saving"
                  />
                )}
                <Switch
                  id="notif-toggle"
                  checked={pendingChecked ?? isThisDevice}
                  onCheckedChange={handleNotificationToggle}
                  disabled={isNotifSaving}
                />
              </div>
            )}
          </div>

          {hasReceiver && (
            <div className="flex items-center justify-between gap-3 py-2">
              <p className="text-xs text-muted-foreground">
                送り先:{" "}
                {isThisDevice
                  ? "この端末"
                  : (notifState.kind === "other" && notifState.device?.label) ||
                    "ほかの端末"}
                {partnerEmail && "とパートナー"}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={handleTestNotification}
                disabled={isTestSending || isNotifSaving}
              >
                {isTestSending ? "送信中..." : "試しに送る"}
              </Button>
            </div>
          )}

          <Separator className="my-3" />

          <div className="space-y-2 py-2">
            <div className="space-y-0.5">
              <p className="text-base font-medium">事前通知</p>
              <p className="text-xs text-muted-foreground">
                {hasReceiver
                  ? "当日に加えて、選んだタイミングでもお知らせします"
                  : "記念日通知をONにすると使えます"}
              </p>
            </div>
            {NOTIFY_DAYS_BEFORE_OPTIONS.map(({ days, label }) => (
              <div key={days} className="flex items-center justify-between">
                <Label htmlFor={`notif-before-${days}`} className="text-sm">
                  {label}
                </Label>
                <Switch
                  id={`notif-before-${days}`}
                  checked={notifyDaysBefore.includes(days)}
                  onCheckedChange={(checked) =>
                    handleDaysBeforeToggle(days, checked)
                  }
                  // どの端末でも受け取っていない（fcmToken がない）と、cron は事前通知も送らない
                  disabled={isSettingsLoading || !hasReceiver}
                />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* 2. パートナー連携 */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <LinkIcon className="w-5 h-5 text-primary" />
            <CardTitle className="text-lg">パートナー連携</CardTitle>
          </div>
          <CardDescription>
            共有ONの記念日だけ相手のカレンダーにも表示されるよ
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="text-sm">
            <p className="font-medium">
              状態:{" "}
              {partnerId ? `連携中 (${partnerEmail ?? partnerId})` : "未連携"}
            </p>
            {issuedExpires && expiresCountdown && (
              <p className="text-xs text-muted-foreground">
                招待コード有効期限: あと {expiresCountdown}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Button
              onClick={handleIssueInvite}
              disabled={pairingLoading || !!partnerId}
            >
              招待コードを発行
            </Button>
            {issuedCode && (
              <div className="text-sm bg-muted rounded px-3 py-2">
                <p className="font-bold tracking-[0.3em]">{issuedCode}</p>
                <p className="text-xs text-muted-foreground">
                  有効期限までに相手が入力してね
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="invite-code">招待コードを入力</Label>
            <div className="flex gap-2">
              <Input
                id="invite-code"
                placeholder="6桁コード"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                className="uppercase"
                maxLength={6}
              />
              <Button
                onClick={handleAcceptInvite}
                disabled={pairingLoading || !!partnerId}
              >
                連携する
              </Button>
            </div>
          </div>

          <Separator />

          <Button
            variant="outline"
            className="text-destructive border-destructive/40"
            onClick={handleDisconnect}
            disabled={pairingLoading || !partnerId}
          >
            <Unlink className="mr-2 h-4 w-4" />
            連携を解除する
          </Button>
        </CardContent>
      </Card>

      {/* 3. アカウント設定 */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-primary" />
            <CardTitle className="text-lg">アカウント</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">
              ログイン中のメールアドレス
            </span>
            <span className="text-sm text-muted-foreground">{user.email}</span>
          </div>

          <Separator />

          <Button
            variant="destructive"
            className="w-full sm:w-auto"
            onClick={handleLogout}
          >
            <LogOut className="mr-2 h-4 w-4" />
            ログアウト
          </Button>
        </CardContent>
      </Card>

      {/* 4. アプリ情報 */}
      <div className="text-center text-sm text-muted-foreground pt-4 flex flex-col items-center gap-2">
        <div className="flex items-center gap-1">
          <Info className="w-4 h-4" />
          <span>QwerTayu</span>
        </div>
        <div>
          <p>Anniversary Calendar</p>
          <p>Version {process.env.NEXT_PUBLIC_APP_VERSION || "1.0.0"}</p>
        </div>
      </div>
    </div>
  );
}
