"use client";

import { useMemo, useState } from "react";
import Link from "@/components/Link";
import type { NotificationFeedItem } from "@/lib/achievements/notifications";
import { resolveAchievement } from "@/lib/achievements/catalog";
import { formatNotificationDate } from "@/lib/notifications/format";
import { NotificationBody } from "@/components/notifications/NotificationBody";
import { AchievementIcon } from "@/components/achievements/AchievementIcon";
import {
  isMakeupNotificationType,
  makeupNotificationHref,
  makeupNotificationIcon,
} from "@/lib/makeup/notificationTypes";
import { REPLY_NOTIFICATION_TYPE } from "@/lib/notifications/replyNotificationType";
import {
  WELCOME_BACK_NOTIFICATION_ICON,
  WELCOME_BACK_NOTIFICATION_TYPE,
} from "@/lib/notifications/welcomeBackNotificationType";
import {
  MONTHLY_COLLAGE_NOTIFICATION_ICON,
  MONTHLY_COLLAGE_NOTIFICATION_TYPE,
  monthlyCollageNotificationHref,
} from "@/lib/notifications/monthlyCollageNotificationType";
import {
  WRAP_INVITE_NOTIFICATION_ICON,
  WRAP_INVITE_NOTIFICATION_TYPE,
  wrapInviteNotificationHref,
} from "@/lib/notifications/wrapInviteNotificationType";
import {
  WRAP_CREATED_NOTIFICATION_ICON,
  WRAP_CREATED_NOTIFICATION_TYPE,
  wrapCreatedNotificationHref,
} from "@/lib/notifications/wrapCreatedNotificationType";

type Category = "favorite" | "reply" | "achievement" | "other";

const CATEGORIES: { key: Category; label: string }[] = [
  { key: "favorite", label: "リアクション" },
  { key: "reply", label: "スレッド" },
  { key: "achievement", label: "実績" },
  { key: "other", label: "その他" },
];

function categoryOf(n: NotificationFeedItem): Category {
  if (n.type === "favorite") return "favorite";
  if (n.type === REPLY_NOTIFICATION_TYPE) return "reply";
  // 穴埋め系は achievementKey（対象月 perfect-month:YYYY-MM）を持つので、下の実績判定より先に振り分ける。
  if (isMakeupNotificationType(n.type)) return "other";
  // achievementKey を持つ実績通知。それ以外は「その他」に寄せる。
  return n.achievementKey ? "achievement" : "other";
}

export function NotificationsList({
  items,
  selfSeg,
}: {
  items: NotificationFeedItem[];
  selfSeg: string;
}) {
  // アクセス直後は常に全カテゴリ On。
  const [active, setActive] = useState<Set<Category>>(
    () => new Set<Category>(CATEGORIES.map((c) => c.key))
  );

  const toggle = (key: Category) => {
    setActive((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const filtered = useMemo(
    () => items.filter((n) => active.has(categoryOf(n))),
    [items, active]
  );

  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        {CATEGORIES.map((c) => {
          const on = active.has(c.key);
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => toggle(c.key)}
              aria-pressed={on}
              className={
                on
                  ? "rounded-full border border-primary bg-primary px-3 py-1 text-xs font-medium text-primary-foreground transition-colors"
                  : "rounded-full border bg-background px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent"
              }
            >
              {c.label}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-lg border bg-muted/30 px-4 py-8 text-center text-sm text-muted-foreground">
          {items.length === 0 ? "通知はまだありません" : "該当する通知はありません"}
        </p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {filtered.map((n) => {
            const makeupType = isMakeupNotificationType(n.type) ? n.type : null;
            const isReminder = makeupType !== null;
            const isFavorite = n.type === "favorite";
            const isReply = n.type === REPLY_NOTIFICATION_TYPE;
            const isWelcomeBack = n.type === WELCOME_BACK_NOTIFICATION_TYPE;
            const isMonthlyCollage = n.type === MONTHLY_COLLAGE_NOTIFICATION_TYPE;
            const isWrapInvite = n.type === WRAP_INVITE_NOTIFICATION_TYPE;
            const isWrapCreated = n.type === WRAP_CREATED_NOTIFICATION_TYPE;
            const a = !isReminder && !isFavorite && !isReply && n.achievementKey ? resolveAchievement(n.achievementKey) : null;
            const href = makeupType
              ? makeupNotificationHref(selfSeg, n.makeup?.ym ?? null)
              : isMonthlyCollage
                ? monthlyCollageNotificationHref(selfSeg, n.monthlyCollage)
                : isWrapInvite
                  ? wrapInviteNotificationHref(n.wrapInvite)
                  : isWrapCreated
                    ? wrapCreatedNotificationHref(n.wrapCreated)
                    : n.image?.pageUrl ?? `/u/${selfSeg}/achievements`;
            return (
              <li key={n.id}>
                <Link
                  href={href}
                  className="flex items-start gap-3 px-3 py-2 transition-colors hover:bg-accent"
                >
                  {!isReminder && n.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={n.image.thumbnailUrl}
                      alt=""
                      className="h-12 w-12 shrink-0 rounded-md object-cover"
                    />
                  ) : (
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                      <AchievementIcon
                        name={
                          makeupType
                            ? makeupNotificationIcon(makeupType)
                            : isWelcomeBack
                              ? WELCOME_BACK_NOTIFICATION_ICON
                              : isMonthlyCollage
                                ? MONTHLY_COLLAGE_NOTIFICATION_ICON
                                : isWrapInvite
                                  ? WRAP_INVITE_NOTIFICATION_ICON
                                  : isWrapCreated
                                    ? WRAP_CREATED_NOTIFICATION_ICON
                                    : a?.icon ?? "Trophy"
                        }
                        className="h-7 w-7"
                      />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <NotificationBody n={n} variant="page" />
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      {formatNotificationDate(n.createdAt)}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
