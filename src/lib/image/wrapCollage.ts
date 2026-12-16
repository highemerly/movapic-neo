/**
 * 年のふりかえり（Wrap）のシェア画像の描画。compute 専用。
 *
 * 人気の投稿（リアクションの多い順に最大4枚）を 2×2 に並べ、上にタイトル（#SHAMEZO<year>）と投稿者の ID、
 * 下にその年の一文（「2026年は95枚投稿しました」）と、月次画像（calendarCollage.ts）と同じブランド表記
 * （SHAMEZO＋ドメイン）を焼き込んだ1枚の JPEG を作る。
 * ID はタイトルのすぐ下に大きめに置く（誰のふりかえりかを、タイムラインで画像だけ見ても分かるように）。
 * 4枚に満たないときは1行に並べる（2×2 の空きマスを作らない）。
 *
 * skia/sharp を top-level import するため、compute の /api/internal/render-wrap ハンドラから
 * **動的 import** される側でのみ評価される（web/worker-front で常駐させない）。
 */

import sharp from "sharp";
import { Canvas, loadImage } from "skia-canvas";
import { ensureFontsLoaded } from "./fonts";
import { calendarFontStack } from "./text";
import { drawCover, paletteOf, roundRectPath } from "./calendarCollage";
import { WRAP_COLLAGE_MAX_IMAGES, type WrapCollageSpec } from "@/lib/wrap/collageTypes";
import { collageCropRect } from "@/lib/wrap/collageCrop";

// 出力解像度の倍率（calendarCollage.ts と同じ考え方。レイアウトは論理pxで書く）。
const SCALE = 2;

const PAD = 28;
const GAP = 10;
const GRID_W = 620;
const HEADER_H = 124;
const FOOTER_H = 112;
const RADIUS = 14;


/** 写真の枚数ごとの並べ方（列数・行数）。 */
function gridOf(n: number): { cols: number; rows: number } {
  return n === 4 ? { cols: 2, rows: 2 } : { cols: n, rows: 1 };
}

export async function renderWrapCollage(
  spec: WrapCollageSpec,
  images: Buffer[]
): Promise<{ buffer: Buffer; contentType: string; width: number; height: number }> {
  if (images.length === 0 || images.length > WRAP_COLLAGE_MAX_IMAGES) {
    throw new Error(`wrap collage needs 1-${WRAP_COLLAGE_MAX_IMAGES} images: ${images.length}`);
  }
  ensureFontsLoaded();
  // 配色・書体は月次画像と同じ選択肢・同じ配色（並べて投稿されても揃って見えるように）。
  const pal = paletteOf(spec.theme);
  const font = (size: number) => calendarFontStack(size, spec.font ?? "hui-font");

  const { cols, rows } = gridOf(images.length);
  const cell = (GRID_W - (cols - 1) * GAP) / cols;
  const gridH = rows * cell + (rows - 1) * GAP;
  const width = PAD * 2 + GRID_W;
  const height = PAD + HEADER_H + gridH + FOOTER_H + PAD;

  // 元画像は保存形式（AVIF）のままでは skia が読めない。文字が見える正方形を切り抜き（collageCrop.ts）、
  // セルの実ピクセルに縮めて PNG にしてから渡す（原寸のまま渡すとデコードと縮小を skia 側でやることに
  // なり、メモリも時間も余計にかかる）。
  const cellPx = Math.round(cell * SCALE);
  const decoded = await Promise.all(
    images.map(async (buf, i) => {
      const { width = 0, height = 0 } = await sharp(buf).metadata();
      const crop = spec.crops[i];
      const r = collageCropRect(width, height, crop?.position ?? "", crop?.size ?? "");
      const png = await sharp(buf)
        .extract({ left: r.left, top: r.top, width: r.side, height: r.side })
        .resize(cellPx, cellPx)
        .png()
        .toBuffer();
      return loadImage(png);
    })
  );

  const canvas = new Canvas(width * SCALE, height * SCALE);
  const ctx = canvas.getContext("2d");
  ctx.scale(SCALE, SCALE);
  ctx.imageSmoothingQuality = "high";
  const centerX = width / 2;

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, width, height);

  // 幅に収まるまで文字を小さくする（長い ID が左右にはみ出さないように）。
  const fitFont = (text: string, size: number, min: number): void => {
    let s = size;
    ctx.font = font(s);
    while (s > min && ctx.measureText(text).width > GRID_W) {
      s -= 1;
      ctx.font = font(s);
    }
  };

  // ヘッダー: タイトル（ハッシュタグ）と、そのすぐ下に投稿者の ID
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = pal.ink;
  const title = `#${spec.serviceName}${spec.year}`;
  fitFont(title, 48, 24);
  ctx.fillText(title, centerX, PAD + HEADER_H * 0.32);
  ctx.fillStyle = pal.subInk;
  fitFont(spec.authorHandle, 28, 14);
  ctx.fillText(spec.authorHandle, centerX, PAD + HEADER_H * 0.76);

  // 写真
  const gridTop = PAD + HEADER_H;
  decoded.forEach((img, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = PAD + col * (cell + GAP);
    const y = gridTop + row * (cell + GAP);
    roundRectPath(ctx, x, y, cell, cell, RADIUS);
    ctx.save();
    ctx.clip();
    drawCover(ctx, img, x, y, cell, cell);
    ctx.restore();
  });

  // フッター: 1行目にその年の一文（「2026年は95枚投稿しました」）、2行目にブランド表記
  // （calendarCollage.ts の1行目と同じ組み方。ID はヘッダーに出したので載せない）。
  const footerTop = gridTop + gridH;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = pal.ink;
  fitFont(spec.summary, 30, 16);
  ctx.fillText(spec.summary, centerX, footerTop + FOOTER_H * 0.36);
  const brandY = footerTop + FOOTER_H * 0.76;
  ctx.textBaseline = "middle";
  ctx.font = font(34);
  const brand = `📱${spec.serviceName}`;
  const brandW = ctx.measureText(brand).width;
  ctx.font = font(20);
  const domainStr = spec.appDomain ? `  ${spec.appDomain}` : "";
  const domainW = domainStr ? ctx.measureText(domainStr).width : 0;
  const line1Start = centerX - (brandW + domainW) / 2;
  ctx.textAlign = "left";
  ctx.font = font(34);
  ctx.fillStyle = pal.ink;
  ctx.fillText(brand, line1Start, brandY);
  if (domainStr) {
    ctx.font = font(20);
    ctx.fillStyle = pal.subInk;
    ctx.fillText(domainStr, line1Start + brandW, brandY + 4);
  }

  const png = Buffer.from(await canvas.toBuffer("png"));
  const buffer = await sharp(png).jpeg({ quality: 88, chromaSubsampling: "4:2:0" }).toBuffer();
  return { buffer, contentType: "image/jpeg", width: width * SCALE, height: height * SCALE };
}
