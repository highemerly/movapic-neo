/**
 * クリスマス（christmas）シーズンの装飾背景。decoration: "christmas"。
 * テキスト本体は overlay 側が「横書き（上）」で描く。ここは背景（夜の色被り＋舞う雪＋積もった雪＋
 * 右下のツリーとプレゼント）を描く。
 *
 * デザイン（雪の夜のツリー）:
 * - 文字は上辺。既存シーズンは右・左・下のどれかなので、上に置いて直前の紅葉狩り（天蓋＋下の文字）と
 *   構図を反転させる。下辺の雪だまりと上下で写真を挟む。
 * - 文字に絡む装飾（電飾ガーランド等）は置かない。行数（最大140文字）で位置が動き、長文で写真の
 *   主役に掛かるため。装飾は行数に依存しない下辺と右下にまとめる。
 * - 右下の雪だまりにツリーを立て、根元にプレゼントを埋める。左下は空けて、写真の主役を隠さない。
 * - 上辺にごく薄い夜の紺を掛け、明るい空の写真でも金の文字を沈ませない。
 * - 雪は写真全体に舞わせるが、中央（写真の主役）と文字の周りは間引く。
 * - 下辺の雪だまりは奥（青白）と手前（白）の2層。明るい写真で白が平らに見えないよう、
 *   縁の上に薄い青の影を落とす。
 * - 雪・オーナメントの配置は、文字列と寸法から導出した seed で決める（プレビューと投稿結果が一致する）。
 * 数値は決め打ち。微調整はこのファイルで行う。
 */

import { CanvasRenderingContext2D } from "skia-canvas";
import { hashString, mulberry32 } from "../stamp/rng";
import { starPath } from "./shared";

type Rgb = [number, number, number];

/** オーナメントの色（この順に繰り返す）。 */
const ORNAMENT_COLORS: Rgb[] = [
  [230, 48, 52], // 赤
  [255, 196, 60], // 金
  [70, 150, 255], // 青
  [240, 240, 250], // 銀
];

/** ツリーの高さ（fontSize 比＝短辺基準）と、画像の高さに対する上限（横長でも大きくしすぎない）。 */
const TREE_HEIGHT_RATIO = 3.0;
const TREE_MAX_HEIGHT_RATIO = 0.26;

function rgba([r, g, b]: Rgb, a: number): string {
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** 雪片（ぼけた丸）。 */
function drawFlake(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, a: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255, 255, 255, ${a})`);
  g.addColorStop(0.55, `rgba(255, 255, 255, ${a * 0.8})`);
  g.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** 雪の結晶（6本の枝＋小枝）。大きめの雪片の一部だけに使う。 */
function drawCrystal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number,
  a: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.strokeStyle = `rgba(255, 255, 255, ${a})`;
  ctx.lineWidth = Math.max(1, r * 0.13);
  ctx.lineCap = "round";
  ctx.shadowColor = "rgba(40, 70, 130, 0.45)";
  ctx.shadowBlur = Math.max(1, r * 0.35);
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const t = (i * Math.PI) / 3;
    const c = Math.cos(t);
    const s = Math.sin(t);
    ctx.moveTo(0, 0);
    ctx.lineTo(c * r, s * r);
    // 小枝（枝の6割の位置から左右へ）。
    const bx = c * r * 0.58;
    const by = s * r * 0.58;
    for (const d of [-1, 1]) {
      const u = t + d * (Math.PI / 4);
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(u) * r * 0.3, by + Math.sin(u) * r * 0.3);
    }
  }
  ctx.stroke();
  ctx.restore();
}

/** 雪面の高さ（y）を x で引く。tops は左端から右端まで等間隔の点。 */
function bankYAt(tops: number[], width: number, x: number): number {
  const n = tops.length - 1;
  const u = Math.max(0, Math.min(n, (x / width) * n));
  const i = Math.min(n - 1, Math.floor(u));
  return tops[i] + (tops[i + 1] - tops[i]) * (u - i);
}

/** 下辺の雪だまり1層。tops=左から右への雪面の高さ（y）。 */
function bankPath(ctx: CanvasRenderingContext2D, width: number, height: number, tops: number[]): void {
  const n = tops.length - 1;
  const xs = tops.map((_, i) => (width * i) / n);
  ctx.beginPath();
  ctx.moveTo(0, height + 1);
  ctx.lineTo(0, tops[0]);
  // 隣り合う点の中点を通る2次曲線でつなぎ、なだらかな起伏にする。
  for (let i = 0; i < n; i++) {
    const mx = (xs[i] + xs[i + 1]) / 2;
    const my = (tops[i] + tops[i + 1]) / 2;
    ctx.quadraticCurveTo(xs[i], tops[i], mx, my);
  }
  ctx.lineTo(width, tops[n]);
  ctx.lineTo(width, height + 1);
  ctx.closePath();
}

/** 光るオーナメント（玉）。 */
function drawOrnament(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: Rgb): void {
  // 光のにじみ。
  const glowR = r * 3.2;
  const glow = ctx.createRadialGradient(x, y, 0, x, y, glowR);
  glow.addColorStop(0, rgba(color, 0.5));
  glow.addColorStop(0.35, rgba(color, 0.16));
  glow.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, glowR, 0, Math.PI * 2);
  ctx.fill();
  // 玉（左上に光沢）。
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.05, x, y, r);
  g.addColorStop(0, "rgba(255, 252, 240, 1)");
  g.addColorStop(0.35, rgba(color, 1));
  g.addColorStop(1, rgba(color.map((v) => v * 0.6) as Rgb, 1));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * ツリー。cx=幹の中心、baseY=いちばん下の段の下端、h=段の頂点から下端まで（星は含まない）。
 * 3段の枝（下ほど幅広）＋段の縁に積もった雪＋オーナメント＋てっぺんの星。
 */
function drawTree(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  h: number,
  rng: () => number
): void {
  const w = h * 0.68;
  // 幹（下は雪に埋まる）。
  ctx.fillStyle = "rgba(70, 40, 24, 1)";
  ctx.fillRect(cx - w * 0.07, baseY - h * 0.06, w * 0.14, h * 0.16);

  // 段: [頂点のy, 下端のy, 下端の幅]。上の段ほど上・細い。下の段を先に描き、上の段を重ねる。
  const tiers: [number, number, number][] = [
    [baseY - h * 0.62, baseY, w],
    [baseY - h * 0.84, baseY - h * 0.3, w * 0.78],
    [baseY - h, baseY - h * 0.56, w * 0.56],
  ];
  const ornaments: [number, number][] = [];
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = Math.max(2, h * 0.03);
  for (const [top, bottom, tw] of tiers) {
    const left = cx - tw / 2;
    const right = cx + tw / 2;
    const scallops = 4;
    const sh = (bottom - top) * 0.1; // 下端の波（枝先の房）の垂れ
    const edge = () => {
      ctx.moveTo(cx, top);
      ctx.quadraticCurveTo(cx - tw * 0.18, top + (bottom - top) * 0.5, left, bottom);
      for (let i = 0; i < scallops; i++) {
        const x0 = left + (tw * i) / scallops;
        const x1 = left + (tw * (i + 1)) / scallops;
        ctx.quadraticCurveTo((x0 + x1) / 2, bottom + sh * 2, x1, bottom);
      }
      ctx.quadraticCurveTo(cx + tw * 0.18, top + (bottom - top) * 0.5, cx, top);
    };
    // 枝（右へ向かって暗くして立体に見せる）。
    const g = ctx.createLinearGradient(left, 0, right, 0);
    g.addColorStop(0, "rgba(46, 128, 72, 1)");
    g.addColorStop(0.5, "rgba(28, 98, 54, 1)");
    g.addColorStop(1, "rgba(14, 62, 34, 1)");
    ctx.fillStyle = g;
    ctx.beginPath();
    edge();
    ctx.closePath();
    ctx.fill();

    // 下端の房に積もった雪。
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0)";
    ctx.strokeStyle = "rgba(250, 252, 255, 0.95)";
    ctx.lineWidth = Math.max(2, h * 0.035);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(left, bottom);
    for (let i = 0; i < scallops; i++) {
      const x0 = left + (tw * i) / scallops;
      const x1 = left + (tw * (i + 1)) / scallops;
      ctx.quadraticCurveTo((x0 + x1) / 2, bottom + sh * 2, x1, bottom);
    }
    ctx.stroke();
    ctx.restore();

    // オーナメントの位置（段の下半分、縁の内側）。
    const n = 2 + Math.round(tw / (w * 0.4));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const yy = top + (bottom - top) * (0.55 + rng() * 0.25);
      // その高さでの段の半幅（頂点から下端へ線形に広がる）。
      const half = (tw / 2) * ((yy - top) / (bottom - top)) * 0.78;
      ornaments.push([cx - half + half * 2 * t + (rng() - 0.5) * half * 0.15, yy]);
    }
  }
  ctx.restore();

  // オーナメント。
  let ci = Math.floor(rng() * ORNAMENT_COLORS.length);
  const r = Math.max(2, h * 0.032);
  for (const [x, y] of ornaments) {
    drawOrnament(ctx, x, y, r, ORNAMENT_COLORS[ci % ORNAMENT_COLORS.length]);
    ci++;
  }

  // てっぺんの星（光のにじみ＋金の星）。
  const sy = baseY - h - h * 0.02;
  const sr = h * 0.085;
  const glow = ctx.createRadialGradient(cx, sy, 0, cx, sy, sr * 3);
  glow.addColorStop(0, "rgba(255, 214, 90, 0.6)");
  glow.addColorStop(0.4, "rgba(255, 214, 90, 0.18)");
  glow.addColorStop(1, "rgba(255, 214, 90, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, sy, sr * 3, 0, Math.PI * 2);
  ctx.fill();
  const sg = ctx.createRadialGradient(cx, sy, 0, cx, sy, sr);
  sg.addColorStop(0, "rgba(255, 246, 200, 1)");
  sg.addColorStop(1, "rgba(250, 190, 40, 1)");
  ctx.fillStyle = sg;
  starPath(ctx, cx, sy, sr);
  ctx.fill();
}

/** プレゼントの箱（リボン付き）。x=左端、bottomY=底、s=一辺。 */
function drawPresent(
  ctx: CanvasRenderingContext2D,
  x: number,
  bottomY: number,
  s: number,
  box: string,
  ribbon: string
): void {
  const y = bottomY - s;
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.3)";
  ctx.shadowBlur = Math.max(1, s * 0.12);
  ctx.fillStyle = box;
  ctx.fillRect(x, y, s, s);
  ctx.restore();
  ctx.fillStyle = ribbon;
  ctx.fillRect(x + s * 0.42, y, s * 0.16, s);
  ctx.fillRect(x, y + s * 0.38, s, s * 0.16);
  // 蝶結び。
  ctx.beginPath();
  ctx.ellipse(x + s * 0.34, y - s * 0.08, s * 0.16, s * 0.1, -0.5, 0, Math.PI * 2);
  ctx.ellipse(x + s * 0.66, y - s * 0.08, s * 0.16, s * 0.1, 0.5, 0, Math.PI * 2);
  ctx.fill();
}

/** クリスマス：夜の色被り＋舞う雪＋下辺の雪だまり＋右下のツリーとプレゼント。 */
export function drawChristmas(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
  height: number,
  fontSize: number,
  margin: number
): void {
  const f = fontSize;
  const rng = mulberry32(hashString(`christmas:${width}x${height}:${text}`));
  // 1行目の文字の下端（雪を間引く範囲）。行数には依存させない。
  const textBottom = margin + f;

  // 1. 上辺の夜の紺。
  ctx.save();
  const shadeH = Math.min(height, margin + f * 3);
  const shade = ctx.createLinearGradient(0, 0, 0, shadeH);
  shade.addColorStop(0, "rgba(10, 18, 46, 0.42)");
  shade.addColorStop(0.6, "rgba(10, 18, 46, 0.18)");
  shade.addColorStop(1, "rgba(10, 18, 46, 0)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, shadeH);
  ctx.restore();

  // 雪だまりの高さ（先に決めて、雪片を雪だまりの裏に落とさない）。
  // 文字サイズ（＝短辺）基準。高さ基準にすると縦長の画像で雪だまりが太くなる。
  const bankH = f * 0.7;
  const segs = Math.max(5, Math.round(width / (f * 1.8)));
  const backTops: number[] = [];
  const frontTops: number[] = [];
  for (let i = 0; i <= segs; i++) {
    backTops.push(height - bankH * (1.05 + rng() * 0.45));
    frontTops.push(height - bankH * (0.6 + rng() * 0.35));
  }

  // 2. 舞う雪。中央（写真の主役）と文字の周りは間引く。
  ctx.save();
  const count = Math.max(30, Math.min(170, Math.round(((width * height) / (f * f)) * 0.4)));
  const cx = width / 2;
  const cy = height * 0.55;
  const rx = width * 0.3;
  const ry = height * 0.24;
  for (let i = 0; i < count; i++) {
    const x = rng() * width;
    const y = rng() * height;
    const r = f * (0.035 + rng() * rng() * 0.12);
    const a = 0.55 + rng() * 0.4;
    const isCrystal = r > f * 0.09 && rng() < 0.5;
    const rot = rng() * Math.PI;
    const inCenter = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
    if (inCenter && rng() < 0.75) continue;
    if (y < textBottom + f * 0.2 && rng() < 0.85) continue;
    if (y > height - bankH * 0.6) continue;
    if (isCrystal) drawCrystal(ctx, x, y, r * 1.6, rot, a);
    else drawFlake(ctx, x, y, r, a);
  }
  ctx.restore();

  // 3. 奥の雪だまり。縁の上に薄い青の影を落として写真から浮かせる。
  const bankShadow = () => {
    ctx.shadowColor = "rgba(30, 50, 100, 0.35)";
    ctx.shadowBlur = Math.max(2, f * 0.3);
    ctx.shadowOffsetY = -Math.max(1, f * 0.04);
  };
  ctx.save();
  bankShadow();
  const backG = ctx.createLinearGradient(0, height - bankH * 1.5, 0, height);
  backG.addColorStop(0, "rgba(214, 226, 246, 0.96)");
  backG.addColorStop(1, "rgba(186, 204, 236, 0.96)");
  ctx.fillStyle = backG;
  bankPath(ctx, width, height, backTops);
  ctx.fill();
  ctx.restore();

  // 4. 右下のツリー。根元は手前の雪だまりに埋める。横長の写真で大きくなりすぎないよう高さで頭打ち。
  const treeH = Math.min(f * TREE_HEIGHT_RATIO, height * TREE_MAX_HEIGHT_RATIO);
  const treeW = treeH * 0.68;
  const treeX = width - margin - treeW / 2 - f * 0.2;
  const treeBase = bankYAt(frontTops, width, treeX) + bankH * 0.15;
  drawTree(ctx, treeX, treeBase, treeH, rng);

  // 5. 手前の雪だまり。ツリーの根元を埋めるので不透明にする（透けると埋めた部分が見える）。
  ctx.save();
  bankShadow();
  const frontG = ctx.createLinearGradient(0, height - bankH, 0, height);
  frontG.addColorStop(0, "rgba(255, 255, 255, 1)");
  frontG.addColorStop(1, "rgba(226, 236, 250, 1)");
  ctx.fillStyle = frontG;
  bankPath(ctx, width, height, frontTops);
  ctx.fill();
  ctx.restore();

  // 6. ツリーの左の根元にプレゼント（底を雪に少し沈める）。
  const ps = treeH * 0.16;
  const p1x = treeX - treeW * 0.5 - ps * 0.7;
  drawPresent(ctx, p1x, bankYAt(frontTops, width, p1x + ps / 2) + ps * 0.15, ps, "rgba(200, 36, 44, 1)", "rgba(255, 206, 70, 1)");
  const ps2 = ps * 0.75;
  const p2x = p1x + ps * 0.85;
  drawPresent(ctx, p2x, bankYAt(frontTops, width, p2x + ps2 / 2) + ps2 * 0.2, ps2, "rgba(40, 110, 200, 1)", "rgba(245, 245, 250, 1)");
}
