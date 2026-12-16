/**
 * 「ふりかえりを作りませんか？」のモーダルを出す相手か
 * GET /api/v1/wrap/offer … out: { year: number | null }（出すならその年）
 *
 * 認証必須。ログインしたままの人（ログインは最長92日続く）はログイン直後のモーダルをほぼ見ないので、
 * 端末ごとの最初の訪問でも1回出す。その判定に WrapOfferModal が1回だけ呼ぶ（呼んだ年は端末に記録して
 * 二度と呼ばない）。条件はログイン直後のモーダルと同じ（offer.server.ts の wrapOfferYear）。
 * 仕様は docs/features.md「年のふりかえり（Wrap）」。
 */

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { wrapOfferYear } from "@/lib/wrap/offer.server";

function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return json({ error: "認証が必要です" }, 401);
    return json({ year: await wrapOfferYear(user.id) });
  } catch (error) {
    console.error("[wrap] offer check failed", error);
    return json({ error: "確認に失敗しました" }, 500);
  }
}
