-- 未投稿リマインダー: 設定した時間帯（19〜22時台・JST）になっても今日（記録日）の投稿が無ければ、
-- Bot がメンションを送る。仕様は docs/features.md「未投稿リマインダー」。
--
-- users.reminder_hour: 時間帯（JST の時）。NULL=オフ。19〜22 に限るのは、区切り（最大4時）に関係なく
-- 全員にとって「その暦日の記録日」の中に入る時刻だけを選べるようにするため（0〜3時台は 0時区切りの人には
-- もう翌日）。Prisma は CHECK を表現できないので、ここにだけある。
-- users.reminder_visibility: Bot の投稿の公開範囲。既定は direct（未投稿であることを本人以外に見せない）。
-- direct は Bot をフォローしていないと Mastodon の既定の通知ポリシーで「保留中」に入るので unlisted も選べる。
-- private（フォロワー限定）は Bot のフォロワーのホームに流れる点が unlisted と同じで利点が無いので選ばせない。
--
-- 適用は「この列を読むコードをデプロイする前」（docs/architecture.md の通常の順序）。既存のユーザーは
-- オフ（NULL）で入るので、適用からイメージ差し替えまでの間に旧コードが動いても何も変わらない。

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "reminder_hour" INTEGER,
ADD COLUMN     "reminder_visibility" VARCHAR(20) NOT NULL DEFAULT 'direct';

ALTER TABLE "users" ADD CONSTRAINT "users_reminder_hour_check" CHECK ("reminder_hour" IN (19, 20, 21, 22));
ALTER TABLE "users" ADD CONSTRAINT "users_reminder_visibility_check" CHECK ("reminder_visibility" IN ('direct', 'unlisted'));

-- bot_reminders: 送信台帳。1人1日（記録日）1行＝1通まで。定期ジョブは時間帯の中で何度も動くので、
-- 二重送信はこの一意制約で防ぐ。

-- CreateTable
CREATE TABLE "bot_reminders" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "post_date" DATE NOT NULL,
    "hour" INTEGER NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "scheduled_at" TIMESTAMP(3) NOT NULL,
    "sent_at" TIMESTAMP(3),
    "bot_status_id" VARCHAR(64),
    "error" VARCHAR(200),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bot_reminders_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bot_reminders_status_check" CHECK ("status" IN ('scheduled', 'sending', 'sent', 'skipped', 'failed'))
);

-- CreateIndex
CREATE INDEX "bot_reminders_created_at_idx" ON "bot_reminders"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "bot_reminders_user_id_post_date_key" ON "bot_reminders"("user_id", "post_date");

-- AddForeignKey
ALTER TABLE "bot_reminders" ADD CONSTRAINT "bot_reminders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
