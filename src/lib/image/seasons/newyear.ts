/**
 * お正月（newyear）シーズンの装飾背景。decoration: "shimenawa"。
 * テキスト本体は overlay 側が「金の縦書き（右）」で描く。ここは背景（しめ縄＋金の霞＋金箔＋
 * 左下の鏡餅とひつじ）を描く。
 *
 * デザイン（しめ縄と鏡餅）:
 * - 直前の3シーズン（ハロウィン・紅葉狩り・クリスマス）が横書きなので、縦書きに戻して書き初めの
 *   ような構図にする。文字は右、点景は左下に置いて対角に分ける。
 * - しめ縄は上辺の端から端まで渡す。文字と重ねないよう、overlay 側が NEW_YEAR_TOP_INSET_RATIO の
 *   ぶんだけ文字の開始位置を下げる。
 * - ひつじは 2027年の干支（未）。別の年のお正月に使い回すときは描き替える。
 * - 金箔は中央（写真の主役）を間引く。
 * - 配置は文字列と寸法から導出した seed で決める（プレビューと投稿結果が一致する）。
 * 数値は決め打ち。微調整はこのファイルで行う。
 */

import { CanvasRenderingContext2D } from "skia-canvas";
import { hashString, mulberry32 } from "../stamp/rng";

/** しめ縄のぶん、文字の開始位置を下げる量（fontSize 比）。 */
export const NEW_YEAR_TOP_INSET_RATIO = 1.0;

/** 鏡餅の高さ（fontSize 比＝短辺基準）と、画像の高さに対する上限（横長でも大きくしすぎない）。 */
const MOCHI_HEIGHT_RATIO = 2.5;
const MOCHI_MAX_HEIGHT_RATIO = 0.24;

/** しめ縄の中心線。中央がわずかに垂れる。 */
function ropeY(x: number, width: number, f: number): number {
  const u = (x / width) * 2 - 1;
  return f * 0.36 + f * 0.24 * (1 - u * u);
}

/** 紙垂（しで）。稲妻形に折った白い紙。(x, y)=縄に挟む上端の中心、s=1段の幅。 */
function drawShide(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, dir: 1 | -1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.shadowColor = "rgba(40, 20, 10, 0.4)";
  ctx.shadowBlur = Math.max(1, s * 0.25);
  const h = s * 0.95;
  for (let i = 0; i < 4; i++) {
    const left = -s / 2 + i * s * 0.36;
    const top = i * h * 0.72;
    ctx.fillStyle = i % 2 === 0 ? "rgba(255, 255, 255, 1)" : "rgba(232, 234, 240, 1)";
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(left + s, top + h * 0.16);
    ctx.lineTo(left + s, top + h * 1.16);
    ctx.lineTo(left, top + h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** 藁の房（しめの子）。(x, y)=根元。 */
function drawStrawTassel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  rng: () => number
): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(1, len * 0.045);
  for (let i = 0; i < 13; i++) {
    const t = i / 12 - 0.5;
    const l = len * (0.88 + rng() * 0.2);
    ctx.strokeStyle = i % 3 === 0 ? "rgba(168, 124, 52, 1)" : i % 3 === 1 ? "rgba(226, 190, 104, 1)" : "rgba(204, 162, 78, 1)";
    ctx.beginPath();
    ctx.moveTo(x + t * len * 0.16, y);
    ctx.quadraticCurveTo(x + t * len * 0.3, y + l * 0.5, x + t * len * 0.62, y + l);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(196, 34, 40, 1)";
  ctx.lineWidth = Math.max(2, len * 0.1);
  ctx.beginPath();
  ctx.moveTo(x - len * 0.12, y + len * 0.24);
  ctx.lineTo(x + len * 0.12, y + len * 0.24);
  ctx.stroke();
  ctx.restore();
}

/** 上辺に渡すしめ縄。藁を撚った房を斜めに並べ、紙垂と藁の房を交互に下げる。 */
function drawShimenawa(ctx: CanvasRenderingContext2D, width: number, f: number, rng: () => number): void {
  const count = Math.max(2, Math.round(width / (f * 3)));
  for (let i = 0; i < count; i++) {
    const x = (width * (i + 0.5)) / count;
    drawShide(ctx, x, ropeY(x, width, f) + f * 0.12, f * 0.36, x < width / 2 ? 1 : -1);
    if (i > 0) {
      const tx = (width * i) / count;
      drawStrawTassel(ctx, tx, ropeY(tx, width, f) + f * 0.12, f * 0.85, rng);
    }
  }

  const thick = f * 0.5;
  const step = thick * 0.5;
  ctx.save();
  // 縄の下に影を落として写真から浮かせる。
  ctx.save();
  ctx.shadowColor = "rgba(40, 20, 0, 0.5)";
  ctx.shadowBlur = Math.max(2, f * 0.2);
  ctx.shadowOffsetY = f * 0.05;
  ctx.strokeStyle = "rgba(150, 106, 42, 1)";
  ctx.lineWidth = thick * 0.86;
  ctx.beginPath();
  for (let x = -step; x <= width + step; x += step) ctx.lineTo(x, ropeY(x, width, f));
  ctx.stroke();
  ctx.restore();
  // 撚り目。1房ごとに明暗をつけた斜めの楕円を重ねる。
  for (let x = -step; x <= width + step; x += step) {
    ctx.save();
    ctx.translate(x, ropeY(x, width, f));
    ctx.rotate(-0.85);
    const rx = thick * 0.62;
    const ry = thick * 0.25;
    const g = ctx.createLinearGradient(0, -ry, 0, ry);
    g.addColorStop(0, "rgba(246, 218, 142, 1)");
    g.addColorStop(0.55, "rgba(218, 176, 90, 1)");
    g.addColorStop(1, "rgba(150, 104, 40, 1)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(140, 96, 36, 0.45)";
    ctx.lineWidth = Math.max(0.75, f * 0.012);
    for (const k of [-0.35, 0.2]) {
      ctx.beginPath();
      ctx.moveTo(-rx * 0.8, ry * k);
      ctx.lineTo(rx * 0.8, ry * k);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

/** 手描き風の絵の線の色（墨より柔らかい焦げ茶）。 */
const INK = "rgba(74, 46, 34, 1)";

/**
 * 鏡餅（三方＋四方紅の紙＋裏白＋餅2段＋橙）。cx=中心、baseY=底、h=全体の高さ。
 * ふい字の手書きに合わせ、焦げ茶の線とベタ塗りの手描き風にする。グラデーションの陰影と左右対称の
 * 図形で描くと、つるっとした既製品のイラストに見えるため、陰影は付けず、形もわざと少し歪ませる。
 * 座標は h=1・底の中心が原点の単位系。
 */
function drawKagamiMochi(ctx: CanvasRenderingContext2D, cx: number, baseY: number, h: number): void {
  ctx.save();
  ctx.translate(cx, baseY);
  ctx.scale(h, h);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;

  /** 塗ってから線でなぞる。 */
  const shape = (fill: string, lineWidth: number, path: () => void) => {
    ctx.beginPath();
    path();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  };
  const line = (lineWidth: number, path: () => void) => {
    ctx.beginPath();
    path();
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  };

  // 三方の胴（下がわずかに広い）と穴。
  shape("rgba(226, 184, 122, 1)", 0.018, () => {
    ctx.moveTo(-0.235, -0.27);
    ctx.lineTo(-0.262, -0.008);
    ctx.quadraticCurveTo(0.02, 0.006, 0.268, -0.012);
    ctx.lineTo(0.238, -0.27);
    ctx.closePath();
  });
  shape("rgba(122, 78, 46, 1)", 0.012, () => {
    ctx.moveTo(0.006, -0.172);
    ctx.bezierCurveTo(0.03, -0.14, 0.062, -0.135, 0.058, -0.095);
    ctx.bezierCurveTo(0.052, -0.052, -0.048, -0.05, -0.052, -0.094);
    ctx.bezierCurveTo(-0.056, -0.134, -0.02, -0.14, 0.006, -0.172);
    ctx.closePath();
  });
  // 三方の盆（上へ開く浅い箱）と木目。
  shape("rgba(240, 204, 146, 1)", 0.018, () => {
    ctx.moveTo(-0.44, -0.375);
    ctx.lineTo(-0.395, -0.262);
    ctx.quadraticCurveTo(0, -0.252, 0.4, -0.266);
    ctx.lineTo(0.436, -0.382);
    ctx.quadraticCurveTo(0, -0.368, -0.44, -0.375);
    ctx.closePath();
  });
  line(0.008, () => {
    ctx.moveTo(-0.36, -0.305);
    ctx.lineTo(-0.27, -0.302);
    ctx.moveTo(0.25, -0.318);
    ctx.lineTo(0.355, -0.322);
  });

  // 四方紅（白い紙に赤い縁）。盆の前へ角を垂らす。
  shape("rgba(214, 52, 48, 1)", 0.012, () => {
    ctx.moveTo(-0.3, -0.386);
    ctx.lineTo(0.31, -0.39);
    ctx.lineTo(0.012, -0.188);
    ctx.closePath();
  });
  ctx.fillStyle = "rgba(255, 252, 244, 1)";
  ctx.beginPath();
  ctx.moveTo(-0.225, -0.386);
  ctx.lineTo(0.232, -0.39);
  ctx.lineTo(0.01, -0.238);
  ctx.closePath();
  ctx.fill();

  // 裏白。軸に小葉を並べる。左右で長さと垂れ方を変える。
  const fern = (d: 1 | -1, len: number, droop: number) => {
    const at = (t: number): [number, number] => [d * (0.2 + len * t), -0.415 + droop * t * t];
    for (let i = 0; i < 7; i++) {
      const t = 0.12 + i * 0.135;
      const [x, y] = at(t);
      const l = 0.085 * (1.1 - t * 0.65);
      for (const side of [-1, 1]) {
        shape("rgba(96, 146, 84, 1)", 0.008, () => {
          const ex = x + d * l * 0.55;
          const ey = y + side * l;
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + d * l * 0.62, y + side * l * 0.35, ex, ey);
          ctx.quadraticCurveTo(x - d * l * 0.02, y + side * l * 0.7, x, y);
        });
      }
    }
    line(0.012, () => {
      ctx.moveTo(...at(0));
      ctx.quadraticCurveTo(d * (0.2 + len * 0.5), -0.415, ...at(1));
    });
  };
  fern(-1, 0.29, 0.07);
  fern(1, 0.27, 0.1);

  // 餅。底が平らで、重みで裾がふくらんだ形。上の段は少し右へずらす。
  const mochi = (x: number, bottom: number, w: number, t: number) => {
    shape("rgba(255, 252, 244, 1)", 0.02, () => {
      ctx.moveTo(x - w * 0.8, bottom);
      ctx.bezierCurveTo(x - w * 1.08, bottom - t * 0.08, x - w * 1.06, bottom - t * 0.62, x - w * 0.66, bottom - t * 0.88);
      ctx.bezierCurveTo(x - w * 0.34, bottom - t * 1.06, x + w * 0.4, bottom - t * 1.04, x + w * 0.7, bottom - t * 0.84);
      ctx.bezierCurveTo(x + w * 1.1, bottom - t * 0.56, x + w * 1.04, bottom - t * 0.04, x + w * 0.78, bottom + t * 0.01);
      ctx.quadraticCurveTo(x, bottom + t * 0.07, x - w * 0.8, bottom);
      ctx.closePath();
    });
    // 裾の丸みを示す短い線。
    line(0.01, () => {
      ctx.moveTo(x + w * 0.84, bottom - t * 0.42);
      ctx.quadraticCurveTo(x + w * 0.85, bottom - t * 0.2, x + w * 0.7, bottom - t * 0.13);
    });
  };
  mochi(0, -0.385, 0.33, 0.235);
  mochi(0.012, -0.605, 0.225, 0.175);

  // 橙（ややつぶれた丸）とへた・葉1枚。
  shape("rgba(240, 142, 44, 1)", 0.018, () => {
    ctx.moveTo(0.0, -0.944);
    ctx.bezierCurveTo(0.075, -0.955, 0.118, -0.905, 0.112, -0.855);
    ctx.bezierCurveTo(0.106, -0.79, 0.05, -0.772, 0.005, -0.774);
    ctx.bezierCurveTo(-0.05, -0.774, -0.1, -0.8, -0.098, -0.862);
    ctx.bezierCurveTo(-0.096, -0.915, -0.055, -0.942, 0.0, -0.944);
    ctx.closePath();
  });
  ctx.fillStyle = INK;
  for (const [x, y] of [[-0.045, -0.85], [-0.02, -0.815], [0.05, -0.83]]) {
    ctx.beginPath();
    ctx.arc(x, y, 0.006, 0, Math.PI * 2);
    ctx.fill();
  }
  line(0.018, () => {
    ctx.moveTo(0.004, -0.938);
    ctx.lineTo(-0.004, -0.985);
  });
  shape("rgba(96, 146, 84, 1)", 0.012, () => {
    ctx.moveTo(0.0, -0.965);
    ctx.quadraticCurveTo(0.05, -1.035, 0.15, -1.0);
    ctx.quadraticCurveTo(0.09, -0.94, 0.0, -0.965);
  });
  line(0.007, () => {
    ctx.moveTo(0.015, -0.968);
    ctx.quadraticCurveTo(0.06, -0.995, 0.11, -0.995);
  });
  ctx.restore();
}

/** ひつじ（2027年の干支）。正面向きの座り姿。鏡餅と同じ線とベタ塗りで描く。cx=中心、baseY=足元、h=全体の高さ。 */
function drawSheep(ctx: CanvasRenderingContext2D, cx: number, baseY: number, h: number): void {
  const lw = h * 0.024; // 鏡餅（高さが違う）と線の太さを揃える
  /** もこもこの毛。輪郭線は、線の幅だけ大きい同じ形を先に敷いて出す（円の重なりに線が入らない）。 */
  const wool = (x: number, y: number, rx: number, ry: number, n: number, bump: number) => {
    for (const [color, grow] of [[INK, lw], ["rgba(255, 252, 244, 1)", 0]] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 2 - Math.PI / 2;
        const bx = x + Math.cos(t) * rx;
        const by = y + Math.sin(t) * ry;
        const br = bump * (i % 3 === 1 ? 1.14 : 1) + grow;
        ctx.moveTo(bx + br, by);
        ctx.arc(bx, by, br, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  };
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // 足。
  ctx.fillStyle = INK;
  for (const d of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + d * h * 0.15, baseY - h * 0.05, h * 0.085, h * 0.055, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 胴の毛。
  wool(cx, baseY - h * 0.27, h * 0.27, h * 0.17, 11, h * 0.085);

  // 角（顔の左右の渦巻き）。線を敷いてから角の色を重ねる。
  const fy = baseY - h * 0.6;
  for (const d of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const a = -Math.PI * 0.75 + t * Math.PI * 1.75;
      const r = h * 0.12 * (1 - t * 0.62);
      ctx.lineTo(cx + d * (h * 0.285 + Math.cos(a) * r), fy + Math.sin(a) * r);
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = h * 0.065 + lw * 2;
    ctx.stroke();
    ctx.strokeStyle = "rgba(226, 184, 122, 1)";
    ctx.lineWidth = h * 0.065;
    ctx.stroke();
  }
  // 顔。
  ctx.fillStyle = "rgba(250, 222, 196, 1)";
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.ellipse(cx, fy + h * 0.02, h * 0.19, h * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 前髪の毛。
  wool(cx, fy - h * 0.17, h * 0.13, h * 0.055, 8, h * 0.065);

  // 目（にっこり閉じた弧）・鼻と口・ほお。
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1, h * 0.02);
  for (const d of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + d * h * 0.085, fy + h * 0.03, h * 0.034, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + d * h * 0.024, fy + h * 0.105, h * 0.024, 0, Math.PI);
    ctx.stroke();
    ctx.fillStyle = "rgba(240, 130, 120, 0.55)";
    ctx.beginPath();
    ctx.ellipse(cx + d * h * 0.125, fy + h * 0.085, h * 0.034, h * 0.022, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 赤い首紐と鈴。
  const cord = () => {
    ctx.beginPath();
    ctx.arc(cx, fy + h * 0.02, h * 0.225, Math.PI * 0.22, Math.PI * 0.78);
    ctx.stroke();
  };
  ctx.lineWidth = h * 0.035 + lw * 1.4;
  cord();
  ctx.strokeStyle = "rgba(214, 52, 48, 1)";
  ctx.lineWidth = h * 0.035;
  cord();
  const by = fy + h * 0.265;
  ctx.fillStyle = "rgba(246, 200, 76, 1)";
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw * 0.8;
  ctx.beginPath();
  ctx.arc(cx, by, h * 0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, by + h * 0.005);
  ctx.lineTo(cx, by + h * 0.045);
  ctx.stroke();
  ctx.restore();
}

/** お正月：下辺の金の霞＋金箔＋上辺のしめ縄＋左下の鏡餅とひつじ。 */
export function drawNewYear(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
  height: number,
  fontSize: number,
  margin: number
): void {
  const f = fontSize;
  const rng = mulberry32(hashString(`newyear:${width}x${height}:${text}`));

  // 1. 下辺の金の霞。点景の足元を写真になじませる。
  ctx.save();
  const mistH = Math.min(height * 0.3, f * 3);
  const mist = ctx.createLinearGradient(0, height - mistH, 0, height);
  mist.addColorStop(0, "rgba(255, 206, 96, 0)");
  mist.addColorStop(0.6, "rgba(255, 206, 96, 0.25)");
  mist.addColorStop(1, "rgba(250, 190, 70, 0.6)");
  ctx.fillStyle = mist;
  ctx.fillRect(0, height - mistH, width, mistH);
  ctx.restore();

  // 2. 金箔。中央（写真の主役）は間引く。
  ctx.save();
  const count = Math.max(24, Math.min(130, Math.round(((width * height) / (f * f)) * 0.32)));
  for (let i = 0; i < count; i++) {
    const x = rng() * width;
    const y = f + rng() * (height - f);
    const r = f * (0.03 + rng() * rng() * 0.11);
    const rot = rng() * Math.PI;
    const squash = 0.45 + rng() * 0.55;
    const tone = rng();
    const keep = rng();
    const inCenter = ((x - width / 2) / (width * 0.34)) ** 2 + ((y - height / 2) / (height * 0.3)) ** 2 < 1;
    if (inCenter && keep < 0.8) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.shadowColor = "rgba(110, 66, 0, 0.45)";
    ctx.shadowBlur = Math.max(1, r * 0.5);
    ctx.fillStyle =
      tone < 0.4 ? "rgba(255, 232, 150, 0.95)" : tone < 0.8 ? "rgba(246, 200, 76, 0.95)" : "rgba(214, 158, 40, 0.95)";
    ctx.beginPath();
    ctx.moveTo(-r, -r * squash * 0.7);
    ctx.lineTo(r * 0.7, -r * squash);
    ctx.lineTo(r, r * squash * 0.5);
    ctx.lineTo(-r * 0.4, r * squash);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // 3. 上辺のしめ縄。
  drawShimenawa(ctx, width, f, rng);

  // 4. 左下の鏡餅とひつじ。横長の写真で大きくなりすぎないよう高さで頭打ち。
  const mochiH = Math.min(f * MOCHI_HEIGHT_RATIO, height * MOCHI_MAX_HEIGHT_RATIO);
  const baseY = height - margin * 0.6;
  const mochiX = margin * 0.6 + mochiH * 0.5;
  drawKagamiMochi(ctx, mochiX, baseY, mochiH);
  drawSheep(ctx, mochiX + mochiH * 0.86, baseY, mochiH * 0.78);
}
