/**
 * 未投稿リマインダーを手動で動かす（動作確認用）。
 *
 * 本番では periodic の reminder-dispatch が JST 19〜22時台に動く。このスクリプトは時間帯の外でも、指定した
 * 時間帯として判定する。送る相手の判定（区切りを通した今日・投稿済み・送信済み・上限）は本番と同じ関数を通す。
 *
 * 使用方法（env は .env.local → .env の順に自動ロード。シェルの環境変数が最優先）:
 *   # 送る相手を表示するだけ（台帳も送信ジョブも作らない）
 *   npx tsx scripts/run-reminder-dispatch.ts 19
 *   npx tsx scripts/run-reminder-dispatch.ts 19 --user alice@handon.club
 *
 *   # 1人だけに実際に送る（--user 必須）
 *   npx tsx scripts/run-reminder-dispatch.ts 19 --user alice@handon.club --send
 *
 * --send について:
 * - 台帳を作って送信ジョブを積むだけ。送るのは起動中のワーカー（ローカルは `npm run dev`）。1人ならすぐ送る。
 * - 送る直前の確認（その後に投稿した・設定を切った・日が変わった）も本番と同じく効く。
 * - 送るのは env の MASTODON_BOT_* の Bot。本番の env で全員に送ってしまわないよう、1人に絞れるときだけ動かす。
 * - 同じ人・同じ日には1通だけ（台帳がある）。もう一度試すときは bot_reminders のその行を消す。
 */

import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();

import prisma from "@/lib/db";
import { toDbDate } from "@/lib/dayClock.server";
import { dispatchReminders } from "@/lib/reminder/dispatch";
import { isValidReminderHour, REMINDER_HOURS, type ReminderExcluded } from "@/lib/reminder/plan";

function usage(message: string): never {
  console.error(message);
  console.error("使い方: npx tsx scripts/run-reminder-dispatch.ts <19|20|21|22> [--user name@domain] [--send]");
  process.exit(1);
}

/** "name" または "name@domain" のユーザーを1人に決める。 */
async function resolveUser(handle: string): Promise<{ id: string; acct: string; reminderHour: number | null }> {
  const [username, domain] = handle.replace(/^@/, "").split("@");
  const users = await prisma.user.findMany({
    where: { username, ...(domain ? { instance: { domain } } : {}) },
    select: { id: true, username: true, reminderHour: true, instance: { select: { domain: true } } },
  });
  if (users.length === 0) usage(`ユーザーが見つかりません: ${handle}`);
  if (users.length > 1) {
    const accts = users.map((u) => `${u.username}@${u.instance.domain}`).join(", ");
    usage(`複数のユーザーが当てはまります（name@domain で指定してください）: ${accts}`);
  }
  const u = users[0];
  return { id: u.id, acct: `${u.username}@${u.instance.domain}`, reminderHour: u.reminderHour };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const hour = Number(args[0]);
  if (!isValidReminderHour(hour)) usage(`時間帯を ${REMINDER_HOURS.join(" / ")} から指定してください`);
  const send = args.includes("--send");
  const userIdx = args.indexOf("--user");
  const handle = userIdx >= 0 ? args[userIdx + 1] : undefined;
  if (userIdx >= 0 && !handle) usage("--user の後にユーザーを指定してください");
  if (send && !handle) usage("--send のときは --user で1人に絞ってください");

  const user = handle ? await resolveUser(handle) : null;
  if (user && user.reminderHour !== hour) {
    console.warn(
      `[reminder] ${user.acct} の時間帯は ${user.reminderHour ?? "オフ"} です（${hour}時台の対象になりません）。設定画面で ${hour}時台を選んでください`
    );
  }
  if (send) {
    const bot = `${process.env.MASTODON_BOT_ACCT || "(未設定)"}@${process.env.MASTODON_BOT_INSTANCE_DOMAIN || "(未設定)"}`;
    console.log(`[reminder] Bot @${bot} から ${user!.acct} へ送ります`);
  }

  const r = await dispatchReminders({ hour, userId: user?.id, dryRun: !send });
  if (!r) return;
  const accts = await acctsOf([...r.targets, ...r.excluded].map((t) => t.userId));
  console.log(`[reminder] ${hour}時台を選んでいる人${user ? `（${user.acct} に限定）` : ""}: ${r.subscribers}`);
  console.log(`[reminder] 送る相手: ${r.targets.length}（上限超過: ${r.overflow}）`);
  for (const t of r.targets) console.log(`  ${accts.get(t.userId) ?? t.userId}（記録日 ${t.postDate}）`);
  if (r.excluded.length > 0) {
    console.log(`[reminder] 外した人: ${r.excluded.length}`);
    for (const e of r.excluded) console.log(`  ${accts.get(e.userId) ?? e.userId}: ${await describeExcluded(e)}`);
  }
  if (send) console.log(`[reminder] 送信ジョブを積んだ数: ${r.scheduled}（送るのは起動中のワーカー）`);
}

/** userId → "name@domain"。 */
async function acctsOf(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, username: true, instance: { select: { domain: true } } },
  });
  return new Map(users.map((u) => [u.id, `${u.username}@${u.instance.domain}`]));
}

/** 外した理由を、手で確かめられる形で書く（送信済みなら台帳の中身と、もう一度試す方法）。 */
async function describeExcluded(e: ReminderExcluded): Promise<string> {
  if (e.reason === "posted") return `記録日 ${e.postDate} にもう投稿している`;
  const row = await prisma.botReminder.findUnique({
    where: { userId_postDate: { userId: e.userId, postDate: toDbDate(e.postDate) } },
    select: { id: true, hour: true, status: true, error: true, sentAt: true, scheduledAt: true },
  });
  if (!row) return `記録日 ${e.postDate} の分をもう送っている`;
  const at = (row.sentAt ?? row.scheduledAt).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" });
  const detail = [`status=${row.status}`, row.error ? `error=${row.error}` : null, `${row.hour}時台`, `${at} JST`]
    .filter(Boolean)
    .join(", ");
  return (
    `記録日 ${e.postDate} の分の台帳がある（${detail}）。` +
    `もう一度試すときは: DELETE FROM bot_reminders WHERE id = '${row.id}';`
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[reminder] 失敗:", err);
    process.exit(1);
  });
