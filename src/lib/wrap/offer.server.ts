import { cookies } from "next/headers";
import prisma from "@/lib/db";
import { invitingWrapEdition, WRAP_INVITE_MIN_POSTS } from "./config";
import { hasWrapPosts } from "./load.server";
import { WRAP_OFFER_COOKIE, WRAP_OFFER_COOKIE_MAX_AGE_SECONDS } from "./offer";

/**
 * 「ふりかえりを作りませんか？」のモーダルを出す相手なら、その年を返す（出さないなら null）。
 * 条件: 案内の期間中で、その年のページをまだ作っておらず、期間内の公開投稿が WRAP_INVITE_MIN_POSTS 枚以上。
 * ログイン直後（markWrapOfferOnLogin）と、端末ごとの最初の訪問（GET /api/v1/wrap/offer）の両方がこれを使う。
 */
export async function wrapOfferYear(userId: string, now: Date = new Date()): Promise<number | null> {
  const edition = invitingWrapEdition(now);
  if (!edition) return null;
  const existing = await prisma.wrap.findUnique({
    where: { userId_year: { userId, year: edition.year } },
    select: { id: true },
  });
  if (existing) return null;
  if (!(await hasWrapPosts(userId, edition, WRAP_INVITE_MIN_POSTS))) return null;
  return edition.year;
}

/**
 * ログインのコールバックから呼ぶ。モーダルを出す相手なら、そのための Cookie を付ける（ログインのたびに出す）。
 * 失敗してもログインは止めない（呼び出し側で catch する）。
 */
export async function markWrapOfferOnLogin(userId: string, now: Date = new Date()): Promise<void> {
  const year = await wrapOfferYear(userId, now);
  if (year === null) return;

  const cookieStore = await cookies();
  cookieStore.set(WRAP_OFFER_COOKIE, String(year), {
    path: "/",
    maxAge: WRAP_OFFER_COOKIE_MAX_AGE_SECONDS,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    httpOnly: false,
  });
}
