/**
 * 年のふりかえり（Wrap）のシェア投稿
 * POST /api/v1/post/wrap/[year]
 *
 * 認証必須（自分のページがあるときだけ）。プレビューで生成した画像（Blob）を受け取り、本人の
 * アカウントで Fediverse に投稿する。本文（数字の一部＋ハッシュタグ）とページのリンクはサーバー側で
 * 決める（クライアントの値を信任しない）。サービス側には保存しない（月次画像の投稿と同じ）。
 *
 * in: multipart/form-data { image(Blob), visibility }
 * out: { success, postUrl? }
 */

import { NextRequest, NextResponse } from "next/server";
import { getCurrentUserWithValidation } from "@/lib/auth/session";
import { decryptToken } from "@/lib/auth/tokens";
import {
  postToMastodon,
  postToMisskey,
  type MastodonVisibility,
  type MisskeyVisibility,
  type PostResult,
} from "@/lib/fediverse/post";
import { MAX_FILE_SIZE } from "@/types";
import { buildWrapAltText } from "@/lib/wrap/summary";
import { resolveWrapShareTarget } from "@/lib/wrap/share.server";

type Params = { params: Promise<{ year: string }> };

/** シェアの公開範囲。DB に保存しないため PublishVisibility とは別に followers を持つ（月次画像と同じ）。 */
type ShareVisibility = "public" | "unlisted" | "followers";

function normalizeVisibility(v: FormDataEntryValue | null): ShareVisibility | null {
  return v === "public" || v === "unlisted" || v === "followers" ? v : null;
}

function toMastodon(v: ShareVisibility): MastodonVisibility {
  return v === "followers" ? "private" : v;
}

function toMisskey(v: ShareVisibility): MisskeyVisibility {
  return v === "unlisted" ? "home" : v;
}

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const user = await getCurrentUserWithValidation();
    if (!user) {
      return NextResponse.json({ error: "認証が必要です" }, { status: 401 });
    }

    const formData = await request.formData();
    const imageBlob = formData.get("image");
    const visibility = normalizeVisibility(formData.get("visibility"));
    if (!(imageBlob instanceof Blob)) {
      return NextResponse.json({ error: "画像がありません" }, { status: 400 });
    }
    if (!visibility) {
      return NextResponse.json({ error: "公開範囲が不正です" }, { status: 400 });
    }
    if (imageBlob.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: "ファイルサイズが大きすぎます" }, { status: 400 });
    }
    // 生成側は JPEG だけを返す。
    if ((imageBlob.type || "image/jpeg") !== "image/jpeg") {
      return NextResponse.json({ error: "サポートされていない画像形式です" }, { status: 400 });
    }

    const target = await resolveWrapShareTarget(user, (await params).year);
    if (!target) {
      return NextResponse.json({ error: "ふりかえりのページがありません" }, { status: 404 });
    }

    const buffer = Buffer.from(await imageBlob.arrayBuffer());
    const token = decryptToken(user.accessToken);
    const domain = user.instance.domain;
    const common = {
      server: domain,
      accessToken: token,
      imageBuffer: buffer,
      mimeType: "image/jpeg",
      filename: `shamezo-${target.edition.year}.jpg`,
      statusText: target.caption,
      // 本文の末尾に改行してページの URL を付ける（postToXxx の imageUrl 引数）。
      imageUrl: target.pageUrl,
      altText: buildWrapAltText(target.edition.year),
    };

    console.log(
      `[wrap-post] user=${user.username}@${domain} type=${user.instance.type} vis=${visibility} bytes=${buffer.length}`
    );

    // 自動では再試行しない（本文の作成は冪等でなく二重投稿になりうる。月次画像の投稿と同じ方針）。
    let result: PostResult | null;
    if (user.instance.type === "mastodon") {
      result = await postToMastodon({ ...common, visibility: toMastodon(visibility) });
    } else if (user.instance.type === "misskey") {
      result = await postToMisskey({ ...common, visibility: toMisskey(visibility) });
    } else {
      result = { success: false, error: "サポートされていないプラットフォームです" };
    }

    if (!result || !result.success) {
      console.error(`[wrap-post] fediverse failed: status=${result?.statusCode} error=${result?.error}`);
      return NextResponse.json(
        { success: false, error: result?.error ?? "投稿に失敗しました" },
        { status: 502 }
      );
    }
    return NextResponse.json({ success: true, postUrl: result.postUrl });
  } catch (error) {
    console.error("[wrap-post] error", error);
    return NextResponse.json({ error: "投稿に失敗しました" }, { status: 500 });
  }
}
