/**
 * 通知フィードの取得。Notification テーブルを直近90日で読み、表示に必要な情報へ整形する。
 * 種別(type)で情報ソースを区別する（実績・リアクション・皆勤賞の穴埋め・スレッド・おかえり・月次画像）。
 */

import prisma from "@/lib/db";
import { userPathSegment } from "@/lib/userHandle";
import { getFavorServers, getHomeServer } from "@/lib/auth/serverPolicy";
import { getAvatarUrl, getEmojiImageUrl } from "@/lib/avatar";
import { getMutedAuthorKeys } from "@/lib/mutes";
import {
  filterFavoriteFeedByMuted,
  isReplyNotificationVisible,
} from "@/lib/notifications/muteFilter";
import {
  REPLY_NOTIFICATION_TYPE,
  type ReplyFeedData,
} from "@/lib/notifications/replyNotificationType";
import type { FavoriteNotificationData } from "@/lib/notifications/favoriteNotifications";
import {
  WELCOME_BACK_NOTIFICATION_TYPE,
  toWelcomeBackNotificationData,
  type WelcomeBackNotificationData,
} from "@/lib/notifications/welcomeBackNotificationType";
import {
  MONTHLY_COLLAGE_NOTIFICATION_TYPE,
  toMonthlyCollageNotificationData,
  type MonthlyCollageNotificationData,
} from "@/lib/notifications/monthlyCollageNotificationType";
import {
  WRAP_INVITE_NOTIFICATION_TYPE,
  toWrapInviteNotificationData,
  type WrapInviteNotificationData,
} from "@/lib/notifications/wrapInviteNotificationType";
import {
  WRAP_CREATED_NOTIFICATION_TYPE,
  toWrapCreatedNotificationData,
  type WrapCreatedNotificationData,
} from "@/lib/notifications/wrapCreatedNotificationType";
import {
  MAKEUP_NOTIFICATION_TYPES,
  isMakeupNotificationType,
  makeupNotificationYm,
  toMakeupPointNotificationData,
  makeupPointReasonLabel,
  type MakeupPointFeedData,
} from "@/lib/makeup/notificationTypes";

export const NOTIFICATION_WINDOW_DAYS = 90;

/** type="favorite" の表示用データ（avatar・絵文字画像はプロキシ経由に変換済み）。 */
export interface FavoriteFeedData {
  count: number;
  favoriters: {
    acct: string;
    displayName: string | null;
    avatarUrl: string | null;
    profileUrl: string | null;
    /** 押されたリアクション。リアクション導入前の通知には無いので null */
    emoji: string | null;
    emojiImageUrl: string | null;
  }[];
}

export interface NotificationFeedItem {
  id: string;
  type: string;
  /** type="achievement" のとき、獲得した実績キー（表示文言は CATALOG から解決）。
   *  穴埋め系（makeup-*）のとき、対象月キー perfect-month:YYYY-MM。 */
  achievementKey: string | null;
  createdAt: Date;
  /** 関連画像（きっかけ写真 / お気に入りされた写真）。サムネイルURLと画像ページへのリンク。 */
  image: { id: string; pageUrl: string; thumbnailUrl: string } | null;
  /** type="favorite" のとき、お気に入りした相手と総数。 */
  favorite: FavoriteFeedData | null;
  /** 穴埋め系（makeup-*）のとき。ym は対象月（旧通知で取れなければ null）、point は makeup-point の付与内容。 */
  makeup: { ym: string | null; point: MakeupPointFeedData | null } | null;
  /** type="reply" のとき、スレッドに投稿した相手（image はリプライ側の写真）。 */
  reply: ReplyFeedData | null;
  /** type="welcome-back" のとき、何日ぶりの投稿か（image はその投稿）。 */
  welcomeBack: WelcomeBackNotificationData | null;
  /** type="monthly-collage" のとき、対象月（読めない旧形式なら null）。 */
  monthlyCollage: MonthlyCollageNotificationData | null;
  /** type="wrap-invite" のとき、対象の年（読めない形なら null）。 */
  wrapInvite: WrapInviteNotificationData | null;
  /** type="wrap-created" のとき、作ったページの年と slug（読めない形なら null）。 */
  wrapCreated: WrapCreatedNotificationData | null;
  /** 受信者の /u/ パスセグメント（既定インスタンスは素のusername、他は username@domain）。
   *  makeup-reminder のカレンダー遷移などのリンク生成に使う。 */
  recipientUsername: string;
}

function publicBase(): string {
  return (process.env.S3_PUBLIC_URL || "").replace(/\/+$/, "");
}

/**
 * 直近90日の通知を新しい順に返す。limit 未指定なら全件（通知ページ用）。
 *
 * pitfall: 「未指定＝全件」の判定は falsy ではなく undefined で見る。falsy だと limit=0 が
 * 未指定と同じ扱いになり、上限が無言で外れて全件返る（呼び出し側の limit 正規化が壊れたとき
 * 一番重いクエリへ落ちる）。
 */
export async function getRecentNotifications(
  userId: string,
  limit?: number
): Promise<NotificationFeedItem[]> {
  const since = new Date(Date.now() - NOTIFICATION_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const rows = await prisma.notification.findMany({
    where: { userId, createdAt: { gte: since } },
    orderBy: { createdAt: "desc" },
    ...(limit === undefined ? {} : { take: limit }),
    select: {
      id: true,
      type: true,
      achievementKey: true,
      data: true,
      createdAt: true,
      user: { select: { username: true, instance: { select: { domain: true } } } },
      image: {
        select: {
          id: true,
          thumbnailKey: true,
          storageKey: true,
          isDisabled: true,
          replyTo: { select: { userId: true } },
          user: {
            select: {
              username: true,
              displayName: true,
              avatarUrl: true,
              instance: { select: { domain: true } },
            },
          },
        },
      },
    },
  });

  const base = publicBase();
  // ミュートした相手からのお気に入り／リアクション／リプライ通知は出さない（未読の赤ドットにも数えない
  // ＝このAPIが未読判定の元データを兼ねるため、ここで除けば赤ドットも点かない）。
  const mutedAccts = new Set(await getMutedAuthorKeys(userId));

  const items: NotificationFeedItem[] = [];
  for (const r of rows) {
    let favorite: FavoriteFeedData | null = null;
    if (r.type === "favorite") {
      // 写真が削除された（imageId が SET NULL）リアクション通知は、見せる写真も飛び先も無いので
      // 通知ごと隠す（リプライ通知の isReplyNotificationVisible と同じく読み取り時に落とす）。
      if (!r.image) continue;
      const raw = toFavoriteFeedData(r.data);
      const filtered = raw ? filterFavoriteFeedByMuted(raw, mutedAccts) : raw;
      // 完全にミュート相手のみの通知（filtered=null）は通知ごと隠す。
      if (raw && !filtered) continue;
      favorite = filtered;
    }
    let reply: ReplyFeedData | null = null;
    if (r.type === REPLY_NOTIFICATION_TYPE) {
      const authorAcct = r.image
        ? `${r.image.user.username}@${r.image.user.instance.domain}`
        : "";
      const visible = isReplyNotificationVisible(
        {
          recipientUserId: userId,
          replyImage: r.image
            ? {
                isDisabled: r.image.isDisabled,
                parentUserId: r.image.replyTo?.userId ?? null,
                authorAcct,
              }
            : null,
        },
        mutedAccts
      );
      if (!visible) continue;
      reply = {
        displayName: r.image?.user.displayName ?? null,
        acct: authorAcct,
        avatarUrl: getAvatarUrl(r.image?.user.avatarUrl),
      };
    }
    const pointData =
      r.type === MAKEUP_NOTIFICATION_TYPES.POINT ? toMakeupPointNotificationData(r.data) : null;
    const makeup = isMakeupNotificationType(r.type)
      ? {
          ym: makeupNotificationYm(r.achievementKey),
          // 付与理由の表示名は特典サーバー名（env）を含むので、クライアントに渡す前にここで解決する
          point: pointData
            ? { ...pointData, label: makeupPointReasonLabel(pointData.reason, getFavorServers()) }
            : null,
        }
      : null;
    items.push({
      id: r.id,
      type: r.type,
      achievementKey: r.achievementKey,
      createdAt: r.createdAt,
      recipientUsername: userPathSegment(
        r.user.username,
        r.user.instance.domain,
        getHomeServer()
      ),
      image: r.image
        ? {
            id: r.image.id,
            pageUrl: `/u/${userPathSegment(r.image.user.username, r.image.user.instance.domain, getHomeServer())}/status/${r.image.id}`,
            thumbnailUrl: `${base}/${r.image.thumbnailKey || r.image.storageKey}`,
          }
        : null,
      favorite,
      makeup,
      reply,
      welcomeBack:
        r.type === WELCOME_BACK_NOTIFICATION_TYPE ? toWelcomeBackNotificationData(r.data) : null,
      monthlyCollage:
        r.type === MONTHLY_COLLAGE_NOTIFICATION_TYPE
          ? toMonthlyCollageNotificationData(r.data)
          : null,
      wrapInvite:
        r.type === WRAP_INVITE_NOTIFICATION_TYPE ? toWrapInviteNotificationData(r.data) : null,
      wrapCreated:
        r.type === WRAP_CREATED_NOTIFICATION_TYPE ? toWrapCreatedNotificationData(r.data) : null,
    });
  }
  return items;
}

// Notification.data（type="favorite"）を表示用に整形。画像URLはプロキシ経由に変換。
function toFavoriteFeedData(data: unknown): FavoriteFeedData | null {
  const d = data as FavoriteNotificationData | null;
  if (!d || !Array.isArray(d.favoriters)) return null;
  return {
    count: typeof d.count === "number" ? d.count : d.favoriters.length,
    favoriters: d.favoriters.map((f) => ({
      acct: f.acct,
      displayName: f.displayName,
      avatarUrl: getAvatarUrl(f.avatarUrl),
      profileUrl: f.profileUrl,
      emoji: f.emoji ?? null,
      emojiImageUrl: getEmojiImageUrl(f.emojiImageUrl),
    })),
  };
}
