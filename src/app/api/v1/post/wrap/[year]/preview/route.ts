/**
 * 年のふりかえり（Wrap）のシェア画像のプレビュー生成
 * POST /api/v1/post/wrap/[year]/preview
 *
 * 認証必須（自分のページがあるときだけ）。リアクションの多かった写真（最大4枚）を1枚に並べて返す。
 * 生成のみ・投稿はしない。compute を呼ぶため worker-front 配信のパス（/api/v1/post 配下）に置く
 * （docs/architecture.md。再投稿が /api/v1/post/repost にあるのと同じ理由）。
 *
 * body(JSON・任意): { theme?: "light" | "dark", font?: FontFamily }（月次画像と同じ選択肢）
 * out: 生成画像 binary（JPEG）＋ ヘッダ X-Caption（URL エンコード済みの本文・リンク込み）。
 */

import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getImage } from "@/lib/storage/storage";
import { renderWrapCollage } from "@/lib/compute/client";
import { loadWrapBest } from "@/lib/wrap/load.server";
import { appUrl, resolveWrapShareTarget } from "@/lib/wrap/share.server";
import { isValidFont, type FontFamily } from "@/types";
import type { CollageTheme } from "@/lib/calendar/collageTypes";

type Params = { params: Promise<{ year: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  const t0 = Date.now();
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }
    // 配色・書体（未指定・不正値は light・ふい字。月次画像の generate と同じ扱い）。
    let body: { theme?: unknown; font?: unknown } = {};
    try {
      body = await request.json();
    } catch {
      // 本文なし（既定の見た目）でもよい。
    }
    const theme: CollageTheme = body.theme === "dark" ? "dark" : "light";
    const font: FontFamily = isValidFont(body.font) ? body.font : "hui-font";

    const target = await resolveWrapShareTarget(user, (await params).year);
    if (!target) {
      return NextResponse.json({ error: "ふりかえりのページがありません" }, { status: 404 });
    }

    const best = await loadWrapBest(user.id, target.edition);
    // 読めなかった写真は外して並べる（枚数が減るだけで生成は通す）。気づけるようキーを残す。
    const buffers = await Promise.all(
      best.map(async (b) => {
        try {
          return await getImage(b.storageKey);
        } catch (e) {
          console.error(`[wrap-preview] image unreadable key=${b.storageKey}`, e);
          return null;
        }
      })
    );
    // 切り抜き位置（文字の位置・大きさ）は読めた写真と同じ順に揃える。
    const readable = best.flatMap((b, i) => {
      const buf = buffers[i];
      return buf ? [{ buf, crop: { position: b.position, size: b.size } }] : [];
    });
    const images = readable.map((r) => r.buf);
    if (images.length === 0) {
      return NextResponse.json({ error: "写真を読み込めませんでした" }, { status: 500 });
    }

    const result = await renderWrapCollage(
      {
        year: target.edition.year,
        serviceName: "SHAMEZO",
        appDomain: appUrl(),
        authorHandle: `@${user.username}@${user.instance.domain}`,
        crops: readable.map((r) => r.crop),
        summary: target.collageSummary,
        theme,
        font,
      },
      images,
      request.signal
    );
    console.log(
      `[wrap-preview] user=${user.username} year=${target.edition.year} images=${images.length}/${best.length} total=${Date.now() - t0}ms`
    );

    return new NextResponse(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        "Content-Type": result.contentType,
        "Content-Length": String(result.buffer.length),
        "X-Caption": encodeURIComponent(`${target.caption}\n${target.pageUrl}`),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error(`[wrap-preview] error ${Date.now() - t0}ms`, error);
    return NextResponse.json({ error: "画像の生成に失敗しました" }, { status: 500 });
  }
}
