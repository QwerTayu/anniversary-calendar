import { NextResponse } from "next/server";
import { authAdmin, dbAdmin } from "@/lib/firebase/admin";
import { partnerEmailOf } from "@/lib/partner";

export const dynamic = "force-dynamic";

// 設定画面に出す、パートナーのメールアドレス。パートナーの users はルールで読めないので、ここから返す
export async function GET(request: Request) {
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

  try {
    return NextResponse.json({ email: await partnerEmailOf(dbAdmin, uid) });
  } catch (error) {
    console.error("partner error", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
