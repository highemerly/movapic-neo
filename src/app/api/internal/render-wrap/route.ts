/**
 * 内部API: 年のふりかえり（Wrap）のシェア画像の生成（compute 専用・外部Ingressなし）
 * POST /api/internal/render-wrap
 *
 * worker-front から呼ばれる。skia/sharp による描画・エンコードはここ（compute）でのみ実行する。
 * in: multipart
 *   - spec: WrapCollageSpec の JSON 文字列（year/serviceName/appDomain/authorHandle/crops）
 *   - image_0, image_1, ...: 並べる写真（保存済みの原本。並べる順）
 * out: 生成画像 binary（JPEG）＋ メタはヘッダ（Content-Type / X-Width / X-Height）
 */

import { NextRequest, NextResponse } from "next/server";
import { verifyComputeApiKey } from "@/lib/compute/internalAuth";
import {
  WRAP_COLLAGE_MAX_IMAGES,
  isValidWrapCollageSpec,
  type WrapCollageSpec,
} from "@/lib/wrap/collageTypes";

export async function POST(request: NextRequest) {
  const t0 = Date.now();
  if (!verifyComputeApiKey(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const form = await request.formData();
  const specRaw = form.get("spec") as string | null;
  if (!specRaw) {
    return NextResponse.json({ error: "missing spec" }, { status: 400 });
  }

  let spec: WrapCollageSpec;
  try {
    const parsed = JSON.parse(specRaw);
    if (!isValidWrapCollageSpec(parsed)) {
      return NextResponse.json({ error: "invalid spec" }, { status: 400 });
    }
    spec = parsed;
  } catch {
    return NextResponse.json({ error: "invalid spec json" }, { status: 400 });
  }

  const images: Buffer[] = [];
  for (let i = 0; i < WRAP_COLLAGE_MAX_IMAGES; i++) {
    const file = form.get(`image_${i}`) as File | null;
    if (!file) break;
    images.push(Buffer.from(await file.arrayBuffer()));
  }
  if (images.length === 0) {
    return NextResponse.json({ error: "missing images" }, { status: 400 });
  }
  // 切り抜き位置は写真と1対1（並べる順も同じ）。
  if (spec.crops.length !== images.length) {
    return NextResponse.json({ error: "crops mismatch" }, { status: 400 });
  }

  try {
    // skia/sharp は「ハンドラ実行時」にだけ動的ロードする（compute でのみ常駐させる）。
    const { renderWrapCollage } = await import("@/lib/image/wrapCollage");
    const result = await renderWrapCollage(spec, images);

    return new NextResponse(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        "Content-Type": result.contentType,
        "X-Width": String(result.width),
        "X-Height": String(result.height),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error(`[internal/render-wrap] failed ${Date.now() - t0}ms:`, error);
    return NextResponse.json({ error: "render failed" }, { status: 500 });
  }
}
