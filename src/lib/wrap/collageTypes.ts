/**
 * 年のふりかえり（Wrap）のシェア画像の入力。
 *
 * worker-front（compute/client.ts）と compute（image/wrapCollage.ts）の両方が参照するため、
 * skia/sharp に依存しない純粋な型だけをここに置く（calendar/collageTypes.ts と同じ理由）。
 */

import { isValidFont, type FontFamily } from "@/types";
import type { CollageTheme } from "@/lib/calendar/collageTypes";

/** 並べる写真の上限（2×2）。 */
export const WRAP_COLLAGE_MAX_IMAGES = 4;

export interface WrapCollageSpec {
  year: number;
  /** ウォーターマークのサービス名（"SHAMEZO"）。 */
  serviceName: string;
  /** ウォーターマークに併記するアプリの URL（scheme 付き・末尾スラッシュ無し）。 */
  appDomain: string;
  /** 投稿者の ID（例: "@alice@handon.club"）。タイトルのすぐ下に出す。 */
  authorHandle: string;
  /**
   * 写真ごとの文字の位置・大きさ（images と同じ順）。文字が見えるように切り抜く位置を決める
   * （collageCrop.ts。一覧グリッドの ThumbnailImage と同じ見え方）。
   */
  crops: { position: string; size: string }[];
  /** 末尾（サービス名・URL の上）に出す一文（例:「2026年は95枚投稿しました」）。 */
  summary: string;
  /** 配色（月次画像と同じ。未指定は light）。 */
  theme?: CollageTheme;
  /** 全テキストの書体（月次画像と同じ選択肢。未指定はふい字）。 */
  font?: FontFamily;
}

export function isValidWrapCollageSpec(spec: unknown): spec is WrapCollageSpec {
  if (!spec || typeof spec !== "object") return false;
  const s = spec as Record<string, unknown>;
  return (
    typeof s.year === "number" &&
    Number.isInteger(s.year) &&
    typeof s.serviceName === "string" &&
    typeof s.appDomain === "string" &&
    typeof s.authorHandle === "string" &&
    typeof s.summary === "string" &&
    (s.theme === undefined || s.theme === "light" || s.theme === "dark") &&
    (s.font === undefined || isValidFont(s.font)) &&
    Array.isArray(s.crops) &&
    s.crops.length <= WRAP_COLLAGE_MAX_IMAGES &&
    s.crops.every(
      (c) =>
        !!c &&
        typeof c === "object" &&
        typeof (c as Record<string, unknown>).position === "string" &&
        typeof (c as Record<string, unknown>).size === "string"
    )
  );
}
