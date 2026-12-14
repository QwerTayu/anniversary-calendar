// partnerId が相互になっていない（片側だけの）ユーザーを探す。
// 2025-12-25〜ルール修正までのあいだ、クライアントから partnerId を書き換えられたため、その名残がないかを見る。
//
// 使い方（ルート直下の service-account.json で本番につなぐ）:
//   node scripts/check-partners.mjs         読むだけ。見つかったものを出す
//   node scripts/check-partners.mjs --fix   見つかった partnerId を消す
import fs from "node:fs";
import path from "node:path";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import {
  clearOneSidedPartners,
  findOneSidedPartners,
} from "../lib/partner.ts";

const serviceAccount = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "service-account.json"), "utf8")
);
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

const found = await findOneSidedPartners(db);
console.log(`👀 project: ${serviceAccount.project_id}`);

if (found.length === 0) {
  console.log("✅ 片側だけの partnerId はありません。");
  process.exit(0);
}

console.log(`⚠️ 片側だけの partnerId が ${found.length} 件あります。`);
for (const { userId, partnerId, partnersPartnerId } of found) {
  console.log(
    `  users/${userId}.partnerId = ${partnerId}（相手の partnerId: ${partnersPartnerId}）`
  );
}

if (process.argv.includes("--fix")) {
  await clearOneSidedPartners(db, found);
  console.log("🧹 上の partnerId を消しました。");
} else {
  console.log("消すときは --fix を付けて打ち直してください。");
}
