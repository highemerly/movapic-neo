/**
 * compute（画像生成専用サービス）への内部クライアント。
 *
 * worker-front 側のコード（generate/post route, queue tasks, mention processor）は
 * sharp/skia を直接呼ばず、本クライアント経由で compute に処理を委譲する。
 * compute はステートレス（バイト入出力のみ・S3/DBに触れない）。
 */

import type { ProcessImageResult } from "@/lib/image";
import { ImageProcessError } from "@/lib/errors";
import { RENDER_STAGE_ERROR_STATUS, parseRenderStageError } from "@/lib/errors/renderStageError";
import type { CalendarCollageSpec } from "@/lib/calendar/collageTypes";
import type { WrapCollageSpec } from "@/lib/wrap/collageTypes";
import type {
  Position,
  FontFamily,
  Color,
  Size,
  OutputFormat,
  Arrangement,
} from "@/types";

// タイムアウト階層の最内: compute(18s) < generate(22s) < client(25s)。
// 内側を先に abort させ、generate が諦めた後も compute 処理が走り続ける無駄を防ぐ。
const COMPUTE_TIMEOUT_MS = 18000;

function computeBase(): string {
  const url = process.env.COMPUTE_SERVICE_URL;
  if (!url) {
    throw new Error("COMPUTE_SERVICE_URL is not set");
  }
  return url.replace(/\/+$/, "");
}

function computeApiKey(): string {
  const key = process.env.COMPUTE_API_KEY;
  if (!key) {
    throw new Error("COMPUTE_API_KEY is not set");
  }
  return key;
}

/** compute からの応答。本文は読み切った状態で返す（下の pitfall 参照）。 */
interface ComputeResponse {
  ok: boolean;
  status: number;
  headers: Headers;
  body: Buffer;
}

async function computeFetch(
  path: string,
  form: FormData,
  externalSignal?: AbortSignal,
): Promise<ComputeResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), COMPUTE_TIMEOUT_MS);
  // クライアントが諦めて接続を切ると Next が request.signal を abort する。
  // それを compute 呼び出しへ伝播させ、無駄な合成処理を続けない。
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onExternalAbort);
  }
  try {
    const res = await fetch(`${computeBase()}${path}`, {
      method: "POST",
      headers: { "X-API-Key": computeApiKey() },
      body: form,
      signal: controller.signal,
    });
    // pitfall: fetch の await は「ヘッダ受信」で解決する。Response をそのまま返して呼び出し側で
    // 本文を読むと、その時点で timer は finally で解除済み＝本文受信が無制限になり、compute が
    // 途中で黙ると呼び出し元が永久に待つ。ここで読み切ってからタイマーを止める。
    const body = Buffer.from(await res.arrayBuffer());
    return { ok: res.ok, status: res.status, headers: res.headers, body };
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
  }
}

function bufferToBlob(buffer: Buffer): Blob {
  return new Blob([new Uint8Array(buffer)]);
}

export interface RenderImageParams {
  imageBuffer: Buffer;
  text: string;
  position: Position;
  color: Color;
  size: Size;
  font: FontFamily;
  output: OutputFormat;
  arrangement: Arrangement;
  /** シーズン（期間限定）キー。セット時はスタイル系は送らず compute がプリセットで描画する */
  season?: string | null;
  requestId?: string;
  /** クライアント切断時に compute 呼び出しも中断するための signal（generate route の request.signal） */
  signal?: AbortSignal;
}

/** 文字入れ画像を compute で生成する（processImage 相当）。 */
export async function renderImage(
  p: RenderImageParams
): Promise<ProcessImageResult> {
  const form = new FormData();
  form.append("image", bufferToBlob(p.imageBuffer), "image");
  form.append("text", p.text);
  form.append("output", p.output);
  if (p.season) {
    // シーズン時はスタイル系をプリセットで上書きするため送らない（compute 側が許容）。
    form.append("season", p.season);
  } else {
    form.append("position", p.position);
    form.append("color", p.color);
    form.append("size", p.size);
    form.append("font", p.font);
    form.append("arrangement", p.arrangement);
  }
  if (p.requestId) form.append("requestId", p.requestId);

  const res = await computeFetch("/api/internal/render", form, p.signal);
  if (res.status === RENDER_STAGE_ERROR_STATUS) {
    const stageError = parseRenderStageError(res.body.toString("utf8"));
    if (stageError) {
      throw new ImageProcessError(stageError.message, stageError.stage, p.requestId);
    }
  }
  if (!res.ok) {
    throw new Error(`compute render failed: ${res.status} ${res.body.toString("utf8")}`);
  }

  return {
    buffer: res.body,
    contentType: res.headers.get("Content-Type") ?? "application/octet-stream",
    extension: res.headers.get("X-Extension") ?? "jpg",
    originalWidth: parseInt(res.headers.get("X-Original-Width") ?? "0", 10),
    originalHeight: parseInt(res.headers.get("X-Original-Height") ?? "0", 10),
  };
}

export interface FinalizeResult {
  thumbnail: Buffer;
  /** JPEG/AVIF のときのみ設定。未対応形式は undefined（呼び出し側で拒否） */
  detectedMime?: string;
  width: number;
  height: number;
  /** 一覧のBlurプレースホルダ用 LQIP（data:image/webp;base64,...）。生成失敗時は undefined */
  blurDataUrl?: string;
}

export interface CalendarCollageResult {
  buffer: Buffer;
  contentType: string;
  width: number;
  height: number;
}

/**
 * カレンダー画像（コラージュ）を compute で生成する。
 * thumbnails は spec.cells[].imageIndex が指す順で渡す（thumb_0..）。
 */
export async function renderCalendarCollage(
  spec: CalendarCollageSpec,
  thumbnails: Buffer[],
  signal?: AbortSignal
): Promise<CalendarCollageResult> {
  const form = new FormData();
  form.append("spec", JSON.stringify(spec));
  thumbnails.forEach((buf, i) => {
    form.append(`thumb_${i}`, bufferToBlob(buf), `thumb_${i}`);
  });

  const res = await computeFetch("/api/internal/render-calendar", form, signal);
  if (!res.ok) {
    throw new Error(
      `compute render-calendar failed: ${res.status} ${res.body.toString("utf8")}`
    );
  }

  return {
    buffer: res.body,
    contentType: res.headers.get("Content-Type") ?? "image/jpeg",
    width: parseInt(res.headers.get("X-Width") ?? "0", 10),
    height: parseInt(res.headers.get("X-Height") ?? "0", 10),
  };
}

/** 年のふりかえり（Wrap）のシェア画像を compute で生成する。images は並べる順。 */
export async function renderWrapCollage(
  spec: WrapCollageSpec,
  images: Buffer[],
  signal?: AbortSignal
): Promise<CalendarCollageResult> {
  const form = new FormData();
  form.append("spec", JSON.stringify(spec));
  images.forEach((buf, i) => {
    form.append(`image_${i}`, bufferToBlob(buf), `image_${i}`);
  });

  const res = await computeFetch("/api/internal/render-wrap", form, signal);
  if (!res.ok) {
    throw new Error(`compute render-wrap failed: ${res.status} ${res.body.toString("utf8")}`);
  }

  return {
    buffer: res.body,
    contentType: res.headers.get("Content-Type") ?? "image/jpeg",
    width: parseInt(res.headers.get("X-Width") ?? "0", 10),
    height: parseInt(res.headers.get("X-Height") ?? "0", 10),
  };
}

/**
 * 保存済み生成画像（AVIF）を Mastodon 向けの JPEG へ変換する。
 * 変換が必要かの判定は resolveUploadFormat（純粋ロジック）側の責務。
 */
export async function transcodeToJpeg(imageBuffer: Buffer): Promise<Buffer> {
  const form = new FormData();
  form.append("image", bufferToBlob(imageBuffer), "image");
  form.append("format", "jpeg");

  const res = await computeFetch("/api/internal/transcode", form);
  if (!res.ok) {
    throw new Error(
      `compute transcode failed: ${res.status} ${res.body.toString("utf8")}`
    );
  }

  return res.body;
}

/** 最終画像の mime 判定＋寸法＋サムネを compute で得る。 */
export async function finalizeImage(
  imageBuffer: Buffer,
  position: Position
): Promise<FinalizeResult> {
  const form = new FormData();
  form.append("image", bufferToBlob(imageBuffer), "image");
  form.append("position", position);

  const res = await computeFetch("/api/internal/finalize", form);
  if (!res.ok) {
    throw new Error(`compute finalize failed: ${res.status} ${res.body.toString("utf8")}`);
  }

  const detected = res.headers.get("X-Detected-Mime") ?? "";
  return {
    thumbnail: res.body,
    detectedMime: detected || undefined,
    width: parseInt(res.headers.get("X-Width") ?? "0", 10),
    height: parseInt(res.headers.get("X-Height") ?? "0", 10),
    blurDataUrl: res.headers.get("X-Blur-Data") ?? undefined,
  };
}
