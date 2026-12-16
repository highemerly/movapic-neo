/**
 * 年のふりかえり（Wrap）のシェア（プレビュー画像の生成・Fediverse への投稿）で共通の下ごしらえ。
 * どちらも本人のページがあるときだけ受け付ける（本文のリンクがそのページを指すため）。
 */

import prisma from "@/lib/db";
import type { SessionUser } from "@/lib/auth/session";
import { getWrapEdition, type WrapEdition } from "./config";
import { loadWrapStats } from "./load.server";
import { buildCollageSummary, buildWrapCaption } from "./summary";

export interface WrapShareTarget {
  edition: WrapEdition;
  /** 本文（数字＋ハッシュタグ）。リンクは含まない。 */
  caption: string;
  /** ページの URL（scheme 付き）。 */
  pageUrl: string;
  /** シェア画像の末尾に焼き込む一文（例:「2026年は95枚投稿しました」）。 */
  collageSummary: string;
}

/** 年が無い・本人のページが無いときは null（呼び出し側で 404）。 */
export async function resolveWrapShareTarget(
  user: Pick<SessionUser, "id">,
  year: string
): Promise<WrapShareTarget | null> {
  const edition = getWrapEdition(year);
  if (!edition) return null;
  const wrap = await prisma.wrap.findUnique({
    where: { userId_year: { userId: user.id, year: edition.year } },
    select: { slug: true },
  });
  if (!wrap) return null;
  const stats = await loadWrapStats(user.id, edition);
  return {
    edition,
    caption: buildWrapCaption(edition.year, stats),
    pageUrl: `${appUrl()}/wrap/${edition.year}/${wrap.slug}`,
    collageSummary: buildCollageSummary(edition.year, stats),
  };
}

/** アプリの URL（scheme 付き・末尾スラッシュ無し）。 */
export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
}
