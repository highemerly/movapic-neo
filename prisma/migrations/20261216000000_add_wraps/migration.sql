-- 年のふりかえり（Wrap）のページ。本人が作成ボタンを押したときだけ1行できる（1人1年1行）。
-- 中身は持たず、表示のたびに締め日までの投稿から計算する（取り下げ・削除した写真を出し続けないため）。
-- slug は推測できない乱数で、URL（/wrap/<year>/<slug>）を知っている人だけが見られる。
--
-- 適用は「この表を読むコードをデプロイする前」（docs/architecture.md の通常の順序）。新しい表なので、
-- 適用からイメージ差し替えまでの間に旧コードが動いても何も変わらない。

-- CreateTable
CREATE TABLE "wraps" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "slug" VARCHAR(32) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wraps_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "wraps_slug_key" ON "wraps"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "wraps_user_id_year_key" ON "wraps"("user_id", "year");

-- AddForeignKey
ALTER TABLE "wraps" ADD CONSTRAINT "wraps_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
