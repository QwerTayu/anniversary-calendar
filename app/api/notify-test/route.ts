import { NextResponse } from "next/server";
import { authAdmin, dbAdmin, messagingAdmin } from "@/lib/firebase/admin";
import { notificationLink, webpushOf } from "@/lib/notification";
import { sendTestNotifications } from "@/lib/test-notification";

export const dynamic = "force-dynamic";

// 設定画面の「試しに送る」。ログインしている本人の端末（users.fcmToken）に送り、
// 画面が notifyPartner: true を送ったときは、連携が相互のパートナーにも
// 「パートナーが通知を試しました」を送る
export async function POST(request: Request) {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let uid: string;
  try {
    uid = (await authAdmin.verifyIdToken(authHeader.slice("Bearer ".length)))
      .uid;
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // 本文がない・JSON でない（古い画面）ときは、パートナーには送らない
  const body = await request.json().catch(() => null);
  const notifyPartner = body?.notifyPartner === true;

  try {
    const link = notificationLink(process.env.VERCEL_PROJECT_PRODUCTION_URL);
    const results = await sendTestNotifications(
      dbAdmin,
      messagingAdmin,
      uid,
      webpushOf(link),
      notifyPartner
    );
    return NextResponse.json(results);
  } catch (error) {
    console.error("notify-test error", error);
    return NextResponse.json({ result: "failed" }, { status: 500 });
  }
}
