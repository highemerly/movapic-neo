/**
 * 未投稿リマインダー（Bot からのメンション）の判定と文面。純粋モジュール（クライアントからも読む）。
 *
 * 設定した時間帯（19〜22時台・JST の時計）になっても「その人の今日（記録日）」に1枚も投稿が無ければ、
 * Bot がメンションを送る。返信すれば Bot 投稿の仕組みでそのまま投稿できる（docs/features.md「未投稿リマインダー」）。
 *
 * **「今日」は必ず持ち主の区切りで決める**（todayOf ＋ Image.postDate）。createdAt の JST 日付で見ると、
 * 2時区切りの人が当日 1:30 に投稿した分（記録は前日）を「今日投稿済み」と誤り、送るべき日に送らない。
 * 区切りは最大4時なので、19〜22時台は全員にとって「その暦日の記録日」の中に入る。0〜3時台を選択肢に
 * 足すときは、0時区切りの人にはもう翌日になっている点を検討すること。
 */

import { todayOf, type BoundarySchedule, type PostDate } from "@/lib/dayClock";

/** 選べる時間帯（JST の時）。 */
export const REMINDER_HOURS = [19, 20, 21, 22] as const;
export type ReminderHour = (typeof REMINDER_HOURS)[number];
/** 設定画面でオンにしたときの時間帯。 */
export const DEFAULT_REMINDER_HOUR: ReminderHour = 21;

/**
 * リマインダーの公開範囲。既定は direct（未投稿であることを本人以外に見せない）。
 * direct は Bot をフォローしていないと Mastodon の既定の通知ポリシーで「保留中の通知」に入るので、
 * 確実に届けたい人は unlisted（非収載）を選べる。private（フォロワー限定）は選ばせない: Bot のフォロワーの
 * ホームに流れる点は unlisted と同じで（返信でないメンションのため）、届きやすさも変わらず、利点が無い。
 */
export const REMINDER_VISIBILITIES = ["direct", "unlisted"] as const;
export type ReminderVisibility = (typeof REMINDER_VISIBILITIES)[number];
export const DEFAULT_REMINDER_VISIBILITY: ReminderVisibility = "direct";

/**
 * 1つの時間帯で送る上限。Bot（Mastodon のローカルアカウント）の投稿は3時間で300件までで、通常の
 * Bot 返信（エラー・実績など）と分け合う。19〜21時台の3時間で最大180通にし、120件を通常の返信に残す。
 */
export const MAX_REMINDERS_PER_SLOT = 60;

/** 時間帯の頭から、送り終える時刻まで（55分）。次の時間帯の送信と重ならないように少し空ける。 */
export const SEND_WINDOW_MS = 55 * 60 * 1000;

const HOUR_MS = 60 * 60 * 1000;
const JST_OFFSET_MS = 9 * HOUR_MS;

export function isValidReminderHour(v: unknown): v is ReminderHour {
  return (REMINDER_HOURS as ReadonlyArray<unknown>).includes(v);
}

export function isValidReminderVisibility(v: unknown): v is ReminderVisibility {
  return (REMINDER_VISIBILITIES as ReadonlyArray<unknown>).includes(v);
}

/** 今が送る時間帯なら、その時（JST の 19〜22）。それ以外は null。 */
export function slotHourOf(now: Date): ReminderHour | null {
  const hour = new Date(now.getTime() + JST_OFFSET_MS).getUTCHours();
  return isValidReminderHour(hour) ? hour : null;
}

/** 今の時間帯の頭（JST の h:00）。JST は UTC から整数時間ずれているだけなので、UTC の時で切り捨てる。 */
export function slotStartOf(now: Date): Date {
  return new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS);
}

export interface ReminderCandidate {
  userId: string;
  schedule: BoundarySchedule;
}

export interface ReminderTarget {
  userId: string;
  postDate: PostDate;
}

/** 送る相手から外した理由。posted=今日もう投稿した / reminded=今日の分を送った（台帳がある）。 */
export type ReminderExcludeReason = "posted" | "reminded";

export interface ReminderExcluded extends ReminderTarget {
  reason: ReminderExcludeReason;
}

/** 「ユーザー × 記録日」のキー（投稿済み・送信済みの集合に使う）。 */
export function reminderKey(userId: string, postDate: PostDate): string {
  return `${userId}:${postDate}`;
}

/**
 * 送る相手を決める。今日（持ち主の区切り）に投稿が無く、今日の分をまだ送っていない人。
 * 上限を超えた分は overflow に入れて送らない（呼び出し側がログに出す）。
 * 外した人は excluded に理由付きで返す（手動実行のスクリプトが「なぜ0人か」を出すため）。
 */
export function planReminders(args: {
  candidates: ReadonlyArray<ReminderCandidate>;
  now: Date;
  /** 投稿がある「ユーザー × 記録日」（reminderKey）。 */
  posted: ReadonlySet<string>;
  /** 既に台帳がある「ユーザー × 記録日」（reminderKey）。 */
  reminded: ReadonlySet<string>;
  max?: number;
}): { targets: ReminderTarget[]; overflow: number; excluded: ReminderExcluded[] } {
  const { candidates, now, posted, reminded, max = MAX_REMINDERS_PER_SLOT } = args;
  const due: ReminderTarget[] = [];
  const excluded: ReminderExcluded[] = [];
  for (const c of candidates) {
    const postDate = todayOf(c.schedule, now);
    const key = reminderKey(c.userId, postDate);
    if (posted.has(key)) excluded.push({ userId: c.userId, postDate, reason: "posted" });
    else if (reminded.has(key)) excluded.push({ userId: c.userId, postDate, reason: "reminded" });
    else due.push({ userId: c.userId, postDate });
  }
  return { targets: due.slice(0, max), overflow: Math.max(0, due.length - max), excluded };
}

/**
 * n 通の送信時刻。今から時間帯の頭+55分までに等間隔で並べる（1通ならすぐ）。
 * Bot の投稿を短時間に集中させないため。15分ごとの後の回（:15〜:45）は残りの時間に詰める。
 */
export function spreadRunAt(n: number, now: Date): Date[] {
  const start = now.getTime();
  const end = slotStartOf(now).getTime() + SEND_WINDOW_MS;
  const step = n > 0 ? Math.max(0, end - start) / n : 0;
  return Array.from({ length: n }, (_, i) => new Date(start + Math.floor(i * step)));
}

/** リマインダーの本文。appUrl が無い環境（開発機など）では Web 投稿の行を出さない。 */
export function buildReminderMessage(acct: string, appUrl: string): string {
  const body = `@${acct} まだ今日の写真がSHAMEZOに投稿されていません！ 画像と文字を返信して、連続投稿記録を続けましょう！`;
  const base = appUrl.replace(/\/+$/, "");
  return base ? `${body}\nまたは、Webから投稿: ${base}/create` : body;
}

/** Bot のプロフィールの URL（設定画面の「フォローしてください」のリンク）。未設定なら null。 */
export function botProfileUrl(instanceUrl: string, botAcct: string): string | null {
  const base = instanceUrl.replace(/\/+$/, "");
  if (!base || !botAcct) return null;
  return `${base}/@${botAcct}`;
}
