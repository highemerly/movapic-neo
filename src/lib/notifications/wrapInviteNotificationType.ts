/**
 * 「年のふりかえりを作れます」通知の type・遷移先・表示文言の単一ソース。
 *
 * ふりかえり（/wrap/<year>）は本人がボタンを押したときだけページができるので、作るきっかけとして
 * 締め日の後に、期間内に公開投稿がある人へ1通送る（作成は定期ジョブ。wrapInviteNotifications.ts）。
 * 仕様は docs/features.md「年のふりかえり（Wrap）」。
 *
 * ベル（NotificationBell）と通知一覧（NotificationsList）で文言・遷移先を二重に書かないよう
 * ここ1箇所から引く。クライアントからも import されるため React・サーバー専用 API・env を import しないこと。
 */

import type { NotificationLines, NotificationVariant } from "./lines";

export const WRAP_INVITE_NOTIFICATION_TYPE = "wrap-invite";

/** type="wrap-invite" の Notification.data。 */
export interface WrapInviteNotificationData {
  year: number;
}

/**
 * 通知の id。ユーザー×年で1通に決めるため決定的にする（定期ジョブが何度走っても重複しない）。
 * Notification には一意制約が無いので、二重作成はこの主キーで弾く。
 */
export function wrapInviteNotificationId(userId: string, year: number): string {
  return `wrap-invite-${userId}-${year}`;
}

/** Notification.data から wrap-invite のペイロードを取り出す（形が違えば null）。 */
export function toWrapInviteNotificationData(data: unknown): WrapInviteNotificationData | null {
  if (typeof data !== "object" || data === null) return null;
  const { year } = data as Record<string, unknown>;
  return typeof year === "number" && Number.isInteger(year) ? { year } : null;
}

/** 本文。年が読めない行は年を出さない。 */
export function wrapInviteNotificationLines(
  data: WrapInviteNotificationData | null,
  variant: NotificationVariant
): NotificationLines {
  const title = data ? `✨${data.year}年のふりかえり` : "✨ふりかえり";
  if (variant === "bell") return { title, detail: "ふりかえりを作れます" };
  return {
    title,
    detail: `${data ? `${data.year}年の` : ""}記録を1ページにまとめて、シェアできます。`,
  };
}

/**
 * 遷移先: その年のふりかえりの入口。作成済みなら入口が本人のページへ転送する
 * （通知を作った後に作成した人も、同じリンクで自分のページに着く）。
 * 年が読めない行は通知一覧（行き先が決まらないため）。
 */
export function wrapInviteNotificationHref(data: WrapInviteNotificationData | null): string {
  return data ? `/wrap/${data.year}` : "/notifications";
}

/** 通知のアイコン名（AchievementIcon に登録済みの lucide アイコン名）。 */
export const WRAP_INVITE_NOTIFICATION_ICON = "Sparkles";
