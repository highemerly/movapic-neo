import { Canvas, CanvasRenderingContext2D } from "skia-canvas";
import { Position, FontFamily, Arrangement } from "@/types";
import { ensureFontsLoaded } from "./fonts";
import {
  PROPORTIONAL_FONTS,
  MONOSPACE_FONTS,
  MARGIN_RATIO,
  STROKE_WIDTH_RATIO,
  splitTextIntoLines,
  splitTextIntoColumns,
  drawTextWithStroke,
  getMonospaceCharWidth,
  measureGrapheme,
  withGraphemeFont,
  fontStack,
  CANVAS_FONT_NAMES,
} from "./text";
import { splitGraphemes, isEmojiGrapheme } from "@/lib/text/grapheme";
import { drawStampText } from "./stamp";
import { drawNeonText } from "./neon";
import { drawSeasonBackground } from "./seasons";
import { HALLOWEEN_BOTTOM_INSET_RATIO } from "./seasons/halloween";
import { NEW_YEAR_TOP_INSET_RATIO } from "./seasons/newyear";
import { getSeasonByKey } from "@/lib/seasons/catalog";

// フォントを登録（overlay/collage 共通のローダーで1回だけ実行）
ensureFontsLoaded();

// フォント名のマッピングは text.ts（skia 非依存）に置いてある。従来どおり
// overlay 経由でも引けるよう再エクスポートする（src/lib/image/index.ts が公開）。
export { CANVAS_FONT_NAMES };

/**
 * 等幅セル（幅＝fontSize）の中で絵文字を中央寄せするためのX補正。
 * 絵文字グリフの送り幅は本文の全角セルより広いため、左端揃えのままだと
 * 右にずれて見える。送り幅の差の半分だけ左へ寄せてセル中心に合わせる。
 * 絵文字以外・プロポーショナル配置では 0（補正なし）。
 */
function emojiCellOffsetX(
  ctx: CanvasRenderingContext2D,
  char: string,
  fontSize: number,
  fontName: string
): number {
  if (!isEmojiGrapheme(char)) return 0;
  return (fontSize - measureGrapheme(ctx, char, fontSize, fontName)) / 2;
}

/**
 * テキストオーバーレイをCanvasで生成
 */
export async function createTextOverlay(
  width: number,
  height: number,
  text: string,
  position: Position,
  fontSize: number,
  fontFamily: FontFamily,
  textColor: string,
  strokeColor: string,
  arrangement: Arrangement,
  season?: string | null
): Promise<Buffer> {
  const canvas = new Canvas(width, height);
  const ctx = canvas.getContext("2d");

  const fontName = CANVAS_FONT_NAMES[fontFamily];
  ctx.font = fontStack(fontSize, fontName);
  ctx.textBaseline = "middle";

  const strokeWidth = Math.max(2, fontSize * STROKE_WIDTH_RATIO);
  const margin = Math.max(10, Math.min(width, height) * MARGIN_RATIO);

  const isVertical = position === "left" || position === "right";

  // シーズン（期間限定）: 特殊モードとして背景＋テキストを専用に描いて return する。
  // 文字の向きはプリセットの position、余白と文字の影は装飾（decoration）ごとに変える。
  const seasonDef = season ? getSeasonByKey(season) : undefined;
  if (seasonDef) {
    const seasonPos = seasonDef.preset.position;
    // tanzaku は「穴＋紐」、shimenawa は「しめ縄」のぶんの余白が上部に要る（他の装飾は 0）。
    const topInset =
      seasonDef.decoration === "tanzaku"
        ? fontSize * 1.7
        : seasonDef.decoration === "shimenawa"
          ? fontSize * NEW_YEAR_TOP_INSET_RATIO
          : 0;
    drawSeasonBackground(ctx, seasonDef.decoration, text, width, height, fontSize, margin, topInset);
    if (seasonDef.decoration === "obake") {
      // 肝試し: 暗転した写真の上で骨白の文字をぼうっと浮かせる、暗く柔らかい影。
      ctx.shadowColor = "rgba(8, 8, 14, 0.85)";
      ctx.shadowBlur = Math.max(2, fontSize * 0.3);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.max(1, fontSize * 0.06);
    } else if (seasonDef.decoration === "tanzaku") {
      // 七夕: 短冊にマジックで書いたような、ほんの少しのにじみ（同色・オフセット0の弱い影）。
      ctx.shadowColor = "rgba(25, 25, 25, 0.5)";
      ctx.shadowBlur = Math.max(1.5, fontSize * 0.05);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    } else if (seasonDef.decoration === "tsukimi") {
      // お月見: 宵に沈めた写真の上で、淡い金の文字を月あかりのように滲ませる紺の影。
      ctx.shadowColor = "rgba(10, 16, 40, 0.75)";
      ctx.shadowBlur = Math.max(2, fontSize * 0.28);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.max(1, fontSize * 0.05);
    } else if (seasonDef.decoration === "lantern") {
      // ハロウィン: 橙の文字をランタンの灯りのように滲ませる紫の影。
      ctx.shadowColor = "rgba(30, 10, 48, 0.8)";
      ctx.shadowBlur = Math.max(2, fontSize * 0.28);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.max(1, fontSize * 0.05);
    } else if (seasonDef.decoration === "momiji") {
      // 紅葉狩り: 写真の上で文字を浮かせる、暗い紅の短い影。
      ctx.shadowColor = "rgba(60, 12, 8, 0.6)";
      ctx.shadowBlur = Math.max(2, fontSize * 0.2);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.max(1, fontSize * 0.05);
    } else if (seasonDef.decoration === "christmas") {
      // クリスマス: 赤・緑の文字を白い縁取りごと写真から浮かせる、暗い影。
      ctx.shadowColor = "rgba(10, 14, 24, 0.55)";
      ctx.shadowBlur = Math.max(2, fontSize * 0.25);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.max(1, fontSize * 0.05);
    } else if (seasonDef.decoration === "shimenawa") {
      // お正月: 金の文字を写真から浮かせる、深い紅の影。
      ctx.shadowColor = "rgba(60, 4, 10, 0.7)";
      ctx.shadowBlur = Math.max(2, fontSize * 0.25);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = Math.max(1, fontSize * 0.05);
    }
    // 残暑見舞い(hagaki): 影の上書きなし＝通常どおり白文字＋黒縁取りで写真の上に直接描く。
    if (seasonPos === "top" || seasonPos === "bottom") {
      // lantern だけが下辺に「かぼちゃの列」のぶんの余白を要る（他の装飾は 0）。
      const bottomInset =
        seasonDef.decoration === "lantern" ? fontSize * HALLOWEEN_BOTTOM_INSET_RATIO : 0;
      drawHorizontalText(
        ctx,
        text,
        seasonPos,
        width,
        height,
        fontSize,
        margin,
        textColor,
        strokeColor,
        strokeWidth,
        "none",
        fontFamily,
        bottomInset,
        seasonDef.preset.textColorCycle
      );
      return Buffer.from(await canvas.toBuffer("png"));
    }
    drawVerticalText(
      ctx,
      text,
      seasonPos,
      width,
      height,
      fontSize,
      margin,
      textColor,
      strokeColor,
      strokeWidth,
      "none",
      fontFamily,
      topInset
    );
    return Buffer.from(await canvas.toBuffer("png"));
  }

  // アレンジに応じた描画方法を選択
  if (arrangement === "stamp") {
    drawStampText(
      ctx,
      text,
      position,
      width,
      height,
      fontSize,
      margin,
      textColor,
      fontName,
      fontFamily
    );
  } else if (isVertical) {
    drawVerticalText(
      ctx,
      text,
      position as "left" | "right",
      width,
      height,
      fontSize,
      margin,
      textColor,
      strokeColor,
      strokeWidth,
      arrangement,
      fontFamily
    );
  } else {
    drawHorizontalText(
      ctx,
      text,
      position as "top" | "bottom",
      width,
      height,
      fontSize,
      margin,
      textColor,
      strokeColor,
      strokeWidth,
      arrangement,
      fontFamily
    );
  }

  return Buffer.from(await canvas.toBuffer("png"));
}

/**
 * 横書きテキストを描画
 */
function drawHorizontalText(
  ctx: CanvasRenderingContext2D,
  text: string,
  position: "top" | "bottom",
  width: number,
  height: number,
  fontSize: number,
  margin: number,
  textColor: string,
  strokeColor: string,
  strokeWidth: number,
  arrangement: Arrangement,
  fontFamily: FontFamily,
  bottomInset = 0,
  textColorCycle?: string[]
): void {
  // 文字色の繰り返し（シーズンのプリセット用。例: クリスマスの赤・緑の交互）。
  // 空白は色を消費しない（空白を挟んでも見える文字の色が交互に並ぶように）。
  let colorIndex = 0;
  const colorOf = (char: string): string => {
    if (!textColorCycle || textColorCycle.length === 0 || /^\s+$/.test(char)) return textColor;
    return textColorCycle[colorIndex++ % textColorCycle.length];
  };
  const maxWidth = width - margin * 2;
  const lineHeight = fontSize * 1.4;
  const useProportional = PROPORTIONAL_FONTS.has(fontFamily);
  const useHalfWidth = MONOSPACE_FONTS.has(fontFamily);
  const fontName = CANVAS_FONT_NAMES[fontFamily];

  // Xスタート: 先頭文字の左端を margin に揃える
  // → Y方向の上端余白（margin）と同じにし、かつフォントサイズに依存しない
  const startX = margin;

  // 行分割（プロポーショナル/等幅対応）
  const lines = splitTextIntoLines(
    ctx,
    text,
    maxWidth,
    useProportional,
    fontSize,
    fontName,
    useHalfWidth
  );

  // Y開始位置（先頭行の中心。baseline=middle）
  let startY: number;
  if (position === "top") {
    // 先頭行の上端を margin に揃える
    startY = margin + fontSize / 2;
  } else {
    // 最終行の下端を height - margin に揃える（上の余白 margin と対称）。
    // bottomInset があればそのぶん持ち上げる。
    startY = height - margin - bottomInset - fontSize / 2 - (lines.length - 1) * lineHeight;
  }

  // 描画
  lines.forEach((line, lineIndex) => {
    const y = startY + lineIndex * lineHeight;
    const lineChars = splitGraphemes(line);

    if (useProportional) {
      // プロポーショナル: 累積幅で配置（xは文字の左端）
      let currentX = startX;
      lineChars.forEach((char) => {
        const charWidth = measureGrapheme(ctx, char, fontSize, fontName);
        const drawX = currentX;
        withGraphemeFont(ctx, char, fontSize, fontName, () => {
          if (arrangement === "neon") {
            drawNeonText(ctx, char, drawX, y, fontSize, textColor);
          } else {
            drawTextWithStroke(ctx, char, drawX, y, colorOf(char), strokeColor, strokeWidth);
          }
        });
        currentX += charWidth;
      });
    } else if (useHalfWidth) {
      // 等幅（半角対応）: 半角は0.5幅、全角は1.0幅（xは文字の左端）
      // 絵文字は実測送り幅で左端揃え、それ以外は半角/全角の等幅セル
      let currentX = startX;
      lineChars.forEach((char) => {
        const charWidth = getMonospaceCharWidth(ctx, char, fontSize, fontName);
        const drawX = currentX;
        withGraphemeFont(ctx, char, fontSize, fontName, () => {
          if (arrangement === "neon") {
            drawNeonText(ctx, char, drawX, y, fontSize, textColor);
          } else {
            drawTextWithStroke(ctx, char, drawX, y, colorOf(char), strokeColor, strokeWidth);
          }
        });
        currentX += charWidth;
      });
    } else {
      // 等幅（半角非対応）: 固定幅で配置
      lineChars.forEach((char, charIndex) => {
        const x = startX + charIndex * fontSize;
        const drawX = x + emojiCellOffsetX(ctx, char, fontSize, fontName);
        withGraphemeFont(ctx, char, fontSize, fontName, () => {
          if (arrangement === "neon") {
            drawNeonText(ctx, char, drawX, y, fontSize, textColor);
          } else {
            drawTextWithStroke(ctx, char, drawX, y, colorOf(char), strokeColor, strokeWidth);
          }
        });
      });
    }
  });
}

/**
 * 縦書きテキストを描画
 */
function drawVerticalText(
  ctx: CanvasRenderingContext2D,
  text: string,
  position: "left" | "right",
  width: number,
  height: number,
  fontSize: number,
  margin: number,
  textColor: string,
  strokeColor: string,
  strokeWidth: number,
  arrangement: Arrangement,
  fontFamily: FontFamily,
  // 上端に追加で空ける余白（シーズンの「穴」のぶんテキスト開始を下げる用）。既定 0。
  topInset = 0
): void {
  const maxHeight = height - margin * 2 - topInset;
  const lineHeight = fontSize * 1.2;
  const charsPerColumn = Math.max(1, Math.floor(maxHeight / lineHeight));
  const columnWidth = fontSize * 1.5;
  const useHalfWidth = MONOSPACE_FONTS.has(fontFamily);
  const fontName = CANVAS_FONT_NAMES[fontFamily];

  // 改行で分割し、各段落を高さに応じてさらに列に分割（純粋関数へ切り出し済み）
  const columns = splitTextIntoColumns(text, charsPerColumn, useHalfWidth);

  // X開始位置（縦書きは右から左へ）
  let startX: number;
  if (position === "right") {
    // 右端を width - margin に揃える（実フォント幅で引く）
    startX = width - margin - fontSize;
  } else {
    // 最左列の左端を margin に揃える（Y方向の上端余白と同じ・フォントサイズに依存しない）
    startX = margin + (columns.length - 1) * columnWidth;
  }

  // Y開始位置（上揃え）。topInset があればそのぶん下げる。
  const startY = margin + topInset + fontSize / 2;

  // 描画
  columns.forEach((column, colIndex) => {
    const x = startX - colIndex * columnWidth;

    column.forEach((charInfo, charIndex) => {
      const { char, isPunctuation, shouldRotate, isHalf } = charInfo;
      const baseY = startY + charIndex * lineHeight;

      // 半角文字はX位置を中央に寄せる（全角の中心に揃える）
      const halfXOffset = isHalf ? fontSize * 0.25 : 0;
      // 絵文字は送り幅が全角セルより広いため、セル中心へ寄せる補正
      const emojiOffset = emojiCellOffsetX(ctx, char, fontSize, fontName);

      // 句読点は右上に配置
      const charX = isPunctuation ? x + fontSize * 0.3 : x + halfXOffset + emojiOffset;
      const charY = isPunctuation ? baseY - fontSize * 0.3 : baseY;

      withGraphemeFont(ctx, char, fontSize, fontName, () => {
        if (shouldRotate) {
          // 回転する文字は文字セルの中心を基準に回転
          // 通常文字は左端基準で描画されるため、中心位置に調整
          const centerX = x + fontSize / 2;
          ctx.save();
          ctx.translate(centerX, charY);
          ctx.rotate(Math.PI / 2);
          ctx.textAlign = "center";
          if (arrangement === "neon") {
            drawNeonText(ctx, char, 0, 0, fontSize, textColor);
          } else {
            drawTextWithStroke(ctx, char, 0, 0, textColor, strokeColor, strokeWidth);
          }
          ctx.restore();
        } else if (arrangement === "neon") {
          drawNeonText(ctx, char, charX, charY, fontSize, textColor);
        } else {
          drawTextWithStroke(ctx, char, charX, charY, textColor, strokeColor, strokeWidth);
        }
      });
    });
  });
}
