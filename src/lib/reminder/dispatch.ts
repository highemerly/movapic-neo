/**
 * 未投稿リマインダーの送信（サーバー専用・IO）。判定・送信時刻・文面は ./plan（純粋・テスト済み）。
 *
 * 流れ:
 * 1. 定期ジョブ（15分ごと）の reminder-dispatch が、JST 19〜22時台だけ、その時間帯を選んだ人のうち
 *    今日（持ち主の区切りの記録日）に投稿が無い人を選び、台帳（bot_reminders）を作って送信ジョブを積む。
 *    送信時刻は時間帯の頭+55分までに散らす（Bot の投稿を短時間に集中させない）。
 * 2. 送信ジョブ（reminder-send）が、送る直前にもう一度確かめてから Bot で送る。
 *
 * 時間帯の中で dispatch は最大4回動く。台帳の (user_id, post_date) の一意制約で1人1日1通に保つので、
 * 後の回は「前の回の取りこぼし（Pod の再起動など）」と「時間帯の途中で設定した人」だけを拾う。
 */

import prisma from "@/lib/db";
import { isUniqueViolation } from "@/lib/db/errors";
import { todayOf, type BoundaryEntry, type PostDate } from "@/lib/dayClock";
import { fromDbDate, loadSchedule, toDbDate } from "@/lib/dayClock.server";
import { sendBotMention } from "@/lib/bot/notify";
import { enqueueReminderSend } from "@/lib/queue";
import {
  buildReminderMessage,
  planReminders,
  reminderKey,
  slotHourOf,
  spreadRunAt,
  type ReminderCandidate,
  type ReminderExcluded,
  type ReminderHour,
  type ReminderVisibility,
} from "./plan";

export interface ReminderSendPayload {
  reminderId: string;
}

/** 台帳を残す日数（ログイン履歴などと同じ92日）。 */
const RETENTION_DAYS = 92;
const DAY_MS = 24 * 60 * 60 * 1000;

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 古い台帳の削除。 */
export async function purgeOldReminders(now: Date = new Date()): Promise<number> {
  const { count } = await prisma.botReminder.deleteMany({
    where: { createdAt: { lt: new Date(now.getTime() - RETENTION_DAYS * DAY_MS) } },
  });
  return count;
}

export interface DispatchResult {
  hour: ReminderHour;
  /** その時間帯を選んでいる人数。 */
  subscribers: number;
  /** 送る相手（dryRun では台帳を作らない）。 */
  targets: Array<{ userId: string; postDate: PostDate }>;
  /** 上限を超えて送らなかった人数。 */
  overflow: number;
  /** 送る相手から外した人と理由（今日もう投稿した・今日の分を送った）。 */
  excluded: ReminderExcluded[];
  /** 台帳を作って送信ジョブを積んだ数。 */
  scheduled: number;
}

/**
 * 今の時間帯を選んだ人へのリマインダーを積む。時間帯の外なら何もしない（null）。
 * hour・userId は手動実行用（scripts/run-reminder-dispatch.ts）: hour を渡すと時間帯の外でもその時間帯として
 * 判定し、userId を渡すとその1人だけを対象にする。
 */
export async function dispatchReminders(
  opts: { now?: Date; hour?: ReminderHour; userId?: string; dryRun?: boolean } = {}
): Promise<DispatchResult | null> {
  const now = opts.now ?? new Date();
  const hour = opts.hour ?? slotHourOf(now);
  if (hour === null) return null;

  const users = await prisma.user.findMany({
    where: { reminderHour: hour, ...(opts.userId ? { id: opts.userId } : {}) },
    select: { id: true },
  });
  const result: DispatchResult = {
    hour,
    subscribers: users.length,
    targets: [],
    overflow: 0,
    excluded: [],
    scheduled: 0,
  };
  if (users.length === 0) return result;

  const ids = users.map((u) => u.id);
  // 区切りの履歴はまとめて1クエリで読む（N+1 を避ける）。行が無い人は 0 時区切り。
  const boundaryRows = await prisma.dayBoundarySetting.findMany({
    where: { userId: { in: ids } },
    select: { userId: true, fromDate: true, hour: true },
  });
  const schedules = new Map<string, BoundaryEntry[]>();
  for (const b of boundaryRows) {
    const arr = schedules.get(b.userId) ?? [];
    arr.push({ fromDate: fromDbDate(b.fromDate), hour: b.hour });
    schedules.set(b.userId, arr);
  }
  // 上限で切るときに毎回同じ人が外れないよう、並びを混ぜる。
  const candidates: ReminderCandidate[] = shuffle(
    ids.map((userId) => ({ userId, schedule: schedules.get(userId) ?? [] }))
  );

  // 今日（記録日）は人ごとに決まる。19〜22時台では全員同じ日になるが、区切りを通して求めた日で引く。
  const todays = [...new Set(candidates.map((c) => todayOf(c.schedule, now)))].map(toDbDate);
  const [postedRows, remindedRows] = await Promise.all([
    // 「投稿あり」は皆勤賞・穴埋めと同じく全投稿で数える（公開・取り下げで絞らない）。
    prisma.image.findMany({
      where: { userId: { in: ids }, postDate: { in: todays } },
      select: { userId: true, postDate: true },
      distinct: ["userId", "postDate"],
    }),
    prisma.botReminder.findMany({
      where: { userId: { in: ids }, postDate: { in: todays } },
      select: { userId: true, postDate: true },
    }),
  ]);
  const keysOf = (rows: Array<{ userId: string; postDate: Date }>) =>
    new Set(rows.map((r) => reminderKey(r.userId, fromDbDate(r.postDate))));

  const { targets, overflow, excluded } = planReminders({
    candidates,
    now,
    posted: keysOf(postedRows),
    reminded: keysOf(remindedRows),
  });
  result.targets = targets;
  result.overflow = overflow;
  result.excluded = excluded;
  if (overflow > 0) {
    console.warn(`[reminder] ${hour}時台: 上限を超えた ${overflow} 人には送りません`);
  }
  if (opts.dryRun) return result;

  const runAts = spreadRunAt(targets.length, now);
  for (const [i, t] of targets.entries()) {
    let reminderId: string;
    try {
      const row = await prisma.botReminder.create({
        data: {
          userId: t.userId,
          postDate: toDbDate(t.postDate),
          hour,
          status: "scheduled",
          scheduledAt: runAts[i],
        },
        select: { id: true },
      });
      reminderId = row.id;
    } catch (err) {
      // 読んでから作るまでの間に、別の回が同じ人・同じ日の台帳を作った。
      if (isUniqueViolation(err)) continue;
      throw err;
    }
    try {
      await enqueueReminderSend({ reminderId }, runAts[i], `reminder:${t.userId}:${t.postDate}`);
      result.scheduled++;
    } catch (err) {
      // 台帳だけ残ると、その日はもう誰も送らなくなる。消して次の回（15分後）に積み直させる。
      console.error(`[reminder] enqueue failed for ${t.userId}:`, err);
      await prisma.botReminder.delete({ where: { id: reminderId } });
    }
  }
  return result;
}

/**
 * 送信ジョブの本体。送る直前に確かめ直す（積んだ後に投稿した・設定を切った人には送らない）。
 * 失敗しても再試行しない（maxAttempts=1）。投稿は冪等でなく、二重に送りうるため。
 */
export async function sendReminder({ reminderId }: ReminderSendPayload): Promise<void> {
  // scheduled → sending を1回だけ通す（同じ台帳の送信ジョブが2本走っても1通にする）。
  const claimed = await prisma.botReminder.updateMany({
    where: { id: reminderId, status: "scheduled" },
    data: { status: "sending" },
  });
  if (claimed.count === 0) return;

  const row = await prisma.botReminder.findUnique({
    where: { id: reminderId },
    select: {
      userId: true,
      postDate: true,
      user: {
        select: {
          username: true,
          reminderHour: true,
          reminderVisibility: true,
          instance: { select: { domain: true } },
        },
      },
    },
  });
  // 積んでから送るまでの間に退会した（台帳ごと消えている）。
  if (!row) return;

  const finish = (data: { status: "sent" | "skipped" | "failed"; error?: string; botStatusId?: string }) =>
    prisma.botReminder.update({
      where: { id: reminderId },
      data: { ...data, ...(data.status === "sent" ? { sentAt: new Date() } : {}) },
    });

  if (row.user.reminderHour === null) {
    await finish({ status: "skipped", error: "turned-off" });
    return;
  }
  const postDate = fromDbDate(row.postDate);
  // 送信が遅れて（ワーカー停止など）持ち主の日が変わっていたら、昨日の分は送らない。
  if (todayOf(await loadSchedule(row.userId), new Date()) !== postDate) {
    await finish({ status: "skipped", error: "day-changed" });
    return;
  }
  const posted = await prisma.image.findFirst({
    where: { userId: row.userId, postDate: row.postDate },
    select: { id: true },
  });
  if (posted) {
    await finish({ status: "skipped", error: "posted" });
    return;
  }

  const acct = `${row.user.username}@${row.user.instance.domain}`;
  const message = buildReminderMessage(acct, process.env.NEXT_PUBLIC_APP_URL || "");
  // 値は DB の CHECK で private / direct に限られている。
  const visibility = row.user.reminderVisibility as ReminderVisibility;
  const sent = await sendBotMention(message, visibility);
  if (sent.ok) {
    await finish({ status: "sent", botStatusId: sent.statusId });
  } else {
    console.error(`[reminder] send failed for ${row.userId}: ${sent.reason}`);
    await finish({ status: "failed", error: sent.reason });
  }
}
