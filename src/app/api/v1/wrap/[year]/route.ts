/**
 * 年のふりかえり（Wrap）のページの作成・削除
 * POST   /api/v1/wrap/[year] … 自分のページを作る（既にあればそれを返す）。期限（closesAt）を過ぎたら
 *                              新しくは作らない（403）。out: { slug, path }
 *                              作ったら本人に通知（wrap-created・ページへのリンク）を1通送る。
 * DELETE /api/v1/wrap/[year] … 自分のページを消す（URL は無効になる）。そのページの通知も消す。out: { success }
 *
 * 認証必須。ページは本人がボタンを押したときだけ作る（URL を知っている人だけが見られる）。
 * 仕様は docs/features.md「年のふりかえり（Wrap）」。
 */

import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import prisma from "@/lib/db";
import { isUniqueViolation } from "@/lib/db/errors";
import { getWrapEdition, isWrapOpen } from "@/lib/wrap/config";
import { hasWrapPosts } from "@/lib/wrap/load.server";
import { generateWrapSlug } from "@/lib/wrap/slug";
import {
  WRAP_CREATED_NOTIFICATION_TYPE,
  wrapCreatedNotificationId,
  wrapCreatedNotificationIdPrefix,
  type WrapCreatedNotificationData,
} from "@/lib/notifications/wrapCreatedNotificationType";

type Params = { params: Promise<{ year: string }> };

function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(_request: NextRequest, { params }: Params) {
  try {
    const user = await getCurrentUser();
    if (!user) return json({ error: "認証が必要です" }, 401);

    const edition = getWrapEdition((await params).year);
    if (!edition) return json({ error: "この年のふりかえりはありません" }, 404);

    const existing = await prisma.wrap.findUnique({
      where: { userId_year: { userId: user.id, year: edition.year } },
      select: { slug: true },
    });
    if (existing) return json({ slug: existing.slug, path: `/wrap/${edition.year}/${existing.slug}` });

    if (!isWrapOpen(edition, new Date())) {
      return json({ error: "ふりかえりの作成の受付は終了しました" }, 403);
    }
    if (!(await hasWrapPosts(user.id, edition))) {
      return json({ error: "この期間の公開投稿がありません" }, 400);
    }

    try {
      // ページと「作りました」通知は同じトランザクションで作る（片方だけ残らないように）。
      // 通知は URL を知っている人だけが見られるページを本人が後から辿るためのもの。
      const slug = generateWrapSlug();
      const data: WrapCreatedNotificationData = { year: edition.year, slug };
      await prisma.$transaction([
        prisma.wrap.create({ data: { userId: user.id, year: edition.year, slug } }),
        prisma.notification.create({
          data: {
            id: wrapCreatedNotificationId(user.id, edition.year, slug),
            userId: user.id,
            type: WRAP_CREATED_NOTIFICATION_TYPE,
            data: { ...data },
          },
        }),
      ]);
      return json({ slug, path: `/wrap/${edition.year}/${slug}` });
    } catch (e) {
      // ボタンの連打などで同時に作られたときは、先にできたほうを返す（1人1年1つ）。
      if (!isUniqueViolation(e)) throw e;
      const raced = await prisma.wrap.findUnique({
        where: { userId_year: { userId: user.id, year: edition.year } },
        select: { slug: true },
      });
      if (!raced) throw e;
      return json({ slug: raced.slug, path: `/wrap/${edition.year}/${raced.slug}` });
    }
  } catch (error) {
    console.error("[wrap] create failed", error);
    return json({ error: "作成に失敗しました" }, 500);
  }
}

export async function DELETE(_request: NextRequest, { params }: Params) {
  try {
    const user = await getCurrentUser();
    if (!user) return json({ error: "認証が必要です" }, 401);

    const edition = getWrapEdition((await params).year);
    if (!edition) return json({ error: "この年のふりかえりはありません" }, 404);

    // ページを消したら「作りました」通知も消す（リンク切れの通知を残さない）。
    await prisma.$transaction([
      prisma.wrap.deleteMany({ where: { userId: user.id, year: edition.year } }),
      prisma.notification.deleteMany({
        where: {
          userId: user.id,
          type: WRAP_CREATED_NOTIFICATION_TYPE,
          id: { startsWith: wrapCreatedNotificationIdPrefix(user.id, edition.year) },
        },
      }),
    ]);
    return json({ success: true });
  } catch (error) {
    console.error("[wrap] delete failed", error);
    return json({ error: "削除に失敗しました" }, 500);
  }
}
