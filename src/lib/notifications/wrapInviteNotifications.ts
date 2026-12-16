/**
 * 「年のふりかえりを作れます」通知の作成（サーバー専用・15分ごとの periodic から呼ぶ）。
 * type・遷移先・文言は wrapInviteNotificationType.ts。
 *
 * 送るのは案内の期間（全員の締め日が終わった時刻〜期限。config.ts の invitingWrapEdition）だけ。
 * 「公開日ちょうど」ではなく「期間中で、まだ送っていなければ」送る（monthly-collage と同じ方式）。
 * デプロイしたら次の周期から配り始め、ジョブが止まっても次の実行で拾う。対象（締め日までの公開投稿の
 * 枚数）は締め日の後には増えないので、遅れて送っても対象はずれない（取り下げ・削除で減ることはある）。
 *
 * IO 層なので unit テストの対象外（CLAUDE.md の方針）。id・文言・遷移先は wrapInviteNotificationType.ts 側でテストする。
 */

import prisma from "@/lib/db";
import { invitingWrapEdition, wrapInviteStart, WRAP_INVITE_MIN_POSTS } from "@/lib/wrap/config";
import { usersWithWrapPosts } from "@/lib/wrap/load.server";
import {
  WRAP_INVITE_NOTIFICATION_TYPE,
  wrapInviteNotificationId,
  type WrapInviteNotificationData,
} from "./wrapInviteNotificationType";

/** 1回の実行で通知するユーザー数の上限（monthly-collage と同じ。残りは次の周期で消化される）。 */
const BATCH = 200;

/**
 * 期間内の公開投稿が WRAP_INVITE_MIN_POSTS 枚以上ある人全員へ1通ずつ作る（まだ受け取っていない人だけ）。
 * ログイン直後のモーダル（offer.server.ts）と違い、作成済みかでは絞らない（1回きりの告知なので）。
 * 作成済みの人が開くと、入口（/wrap/<year>）が自分のページへ転送する。サマリ（作成件数）を返す。
 */
export async function runWrapInviteNotifications(now: Date = new Date()): Promise<string | void> {
  const edition = invitingWrapEdition(now);
  if (!edition) return;

  const eligible = await usersWithWrapPosts(edition, WRAP_INVITE_MIN_POSTS);
  if (eligible.length === 0) return;

  const users = await prisma.user.findMany({
    where: {
      id: { in: eligible },
      // 候補を絞る最適化。この期間に作った wrap-invite は必ずこの年の分（年ごとに期間が重ならない）。
      // 二重作成そのものは決定的な id（skipDuplicates）が弾く。
      notifications: {
        none: { type: WRAP_INVITE_NOTIFICATION_TYPE, createdAt: { gte: wrapInviteStart(edition) } },
      },
    },
    orderBy: { createdAt: "asc" },
    take: BATCH,
    select: { id: true },
  });
  if (users.length === 0) return;

  const data: WrapInviteNotificationData = { year: edition.year };
  const { count } = await prisma.notification.createMany({
    data: users.map((u) => ({
      id: wrapInviteNotificationId(u.id, edition.year),
      userId: u.id,
      type: WRAP_INVITE_NOTIFICATION_TYPE,
      data: { ...data },
    })),
    skipDuplicates: true,
  });
  return `year=${edition.year} created=${count}/${users.length}`;
}
