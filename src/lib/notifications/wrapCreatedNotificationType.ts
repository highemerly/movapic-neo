/**
 * 「年のふりかえりのページを作りました」通知の type・遷移先・表示文言の単一ソース。
 *
 * ふりかえりのページは URL（/wrap/<year>/<slug>）を知っている人だけが見られるので、本人が後から
 * 辿れるよう、作成した時点で本人に1通送る（作成 API でページと同じトランザクションで作る）。
 * ページを削除したら、この通知も消す（リンク切れの通知を残さない）。仕様は docs/features.md「年のふりかえり（Wrap）」。
 *
 * ベル（NotificationBell）と通知一覧（NotificationsList）で文言・遷移先を二重に書かないよう
 * ここ1箇所から引く。クライアントからも import されるため React・サーバー専用 API・env を import しないこと。
 */

import type { NotificationLines, NotificationVariant } from "./lines";

export const WRAP_CREATED_NOTIFICATION_TYPE = "wrap-created";

/** type="wrap-created" の Notification.data。 */
export interface WrapCreatedNotificationData {
  year: number;
  slug: string;
}

/**
 * 通知の id の前置き（ユーザー×年）。削除のときに、この年の通知をまとめて消すのに使う。
 * 作り直すと slug が変わるので、id にも slug を入れて別の通知にする。
 */
export function wrapCreatedNotificationIdPrefix(userId: string, year: number): string {
  return `wrap-created-${userId}-${year}-`;
}

export function wrapCreatedNotificationId(userId: string, year: number, slug: string): string {
  return `${wrapCreatedNotificationIdPrefix(userId, year)}${slug}`;
}

/** Notification.data から wrap-created のペイロードを取り出す（形が違えば null）。 */
export function toWrapCreatedNotificationData(data: unknown): WrapCreatedNotificationData | null {
  if (typeof data !== "object" || data === null) return null;
  const { year, slug } = data as Record<string, unknown>;
  return typeof year === "number" && Number.isInteger(year) && typeof slug === "string" && slug !== ""
    ? { year, slug }
    : null;
}

/** 本文。年が読めない行は年を出さない。 */
export function wrapCreatedNotificationLines(
  data: WrapCreatedNotificationData | null,
  variant: NotificationVariant
): NotificationLines {
  const title = data ? `✨${data.year}年のふりかえり` : "✨ふりかえり";
  if (variant === "bell") return { title, detail: "ページを作りました" };
  return { title, detail: `${data ? `${data.year}年の` : ""}ふりかえりのページを作りました。` };
}

/** 遷移先: 作ったページ（パーマリンク）。読めない行は通知一覧。 */
export function wrapCreatedNotificationHref(data: WrapCreatedNotificationData | null): string {
  return data ? `/wrap/${data.year}/${data.slug}` : "/notifications";
}

/** 通知のアイコン名（AchievementIcon に登録済みの lucide アイコン名）。 */
export const WRAP_CREATED_NOTIFICATION_ICON = "Sparkles";
