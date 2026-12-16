/**
 * 年のふりかえり（Wrap）の DB 読み出し。集計そのものは summary.ts（純粋）。
 */

import prisma from "@/lib/db";
import { dayStart, jstCalendarDateOf } from "@/lib/dayClock";
import { PERFECT_MONTH_CATEGORY } from "@/lib/achievements/perfectMonth";
import { loadSchedule, postDateBetween, withPostDate } from "@/lib/dayClock.server";
import type { WrapEdition } from "./config";
import { WRAP_COLLAGE_MAX_IMAGES } from "./collageTypes";
import {
  buildHeatmap,
  dayAfterCutoff,
  wrapStartedOn,
  pickBest,
  summarizeAchievements,
  summarizeStats,
  summarizeStyle,
  wrapDateRange,
  type HeatmapMonth,
  type WrapAchievements,
  type WrapStats,
  type WrapStyle,
} from "./summary";

/** ページの「人気の投稿」の枚数（2列×3行）。シェア画像は WRAP_COLLAGE_MAX_IMAGES 枚（2×2）。 */
export const WRAP_PAGE_BEST_COUNT = 6;

export interface WrapBestImage {
  id: string;
  storageKey: string;
  thumbnailKey: string | null;
  overlayText: string;
  altText: string | null;
  width: number;
  height: number;
  favoriteCount: number;
  /** 文字の位置・大きさ。一覧グリッドと同じく、文字が見えるように切り抜くのに使う（ThumbnailImage）。 */
  position: string;
  size: string;
  blurDataUrl: string | null;
}

export interface WrapData {
  stats: WrapStats;
  heatmap: HeatmapMonth[];
  best: WrapBestImage[];
  style: WrapStyle | null;
  achievements: WrapAchievements;
}

/**
 * 期間内の公開投稿（取り下げを除く）。ユーザーページ・カレンダーの表示と同じ条件にする
 * （ページを見た人がカレンダーと数字を見比べて食い違わないように）。
 */
async function fetchWrapImages(userId: string, edition: WrapEdition) {
  const { from, to } = wrapDateRange(edition);
  const rows = await prisma.image.findMany({
    where: {
      userId,
      isPublic: true,
      isDisabled: false,
      postDate: postDateBetween(from, to),
    },
    select: {
      id: true,
      postDate: true,
      createdAt: true,
      font: true,
      color: true,
      position: true,
      size: true,
      blurDataUrl: true,
      arrangement: true,
      season: true,
      favoriteCount: true,
      storageKey: true,
      thumbnailKey: true,
      overlayText: true,
      altText: true,
      width: true,
      height: true,
    },
  });
  return withPostDate(rows);
}

/** 期間内の公開投稿（取り下げを除く）の条件。ページの集計（fetchWrapImages）と同じ。 */
function wrapPostWhere(edition: WrapEdition) {
  const { from, to } = wrapDateRange(edition);
  return { isPublic: true, isDisabled: false, postDate: postDateBetween(from, to) };
}

/**
 * 期間内の公開投稿が min 枚以上あるか。作成を受け付けるかは1枚、案内を出すかは
 * WRAP_INVITE_MIN_POSTS 枚で判定する。
 */
export async function hasWrapPosts(
  userId: string,
  edition: WrapEdition,
  min = 1
): Promise<boolean> {
  const rows = await prisma.image.findMany({
    where: { userId, ...wrapPostWhere(edition) },
    select: { id: true },
    take: min,
  });
  return rows.length >= min;
}

/** 期間内の公開投稿が min 枚以上あるユーザーの id（ベルの通知の対象を選ぶのに使う）。 */
export async function usersWithWrapPosts(edition: WrapEdition, min: number): Promise<string[]> {
  const rows = await prisma.image.groupBy({
    by: ["userId"],
    where: wrapPostWhere(edition),
    _count: { _all: true },
    having: { userId: { _count: { gte: min } } },
  });
  return rows.map((r) => r.userId);
}

/**
 * 人気の投稿の1位（リンクのプレビュー画像＝OGP に使う）。並び順は pickBest と同じ
 * （リアクションの多い順・同数は先に投稿したほう）。ページ全体の集計は要らないので1行だけ引く。
 */
export async function loadWrapTopImage(userId: string, edition: WrapEdition) {
  return prisma.image.findFirst({
    where: { userId, ...wrapPostWhere(edition) },
    orderBy: [{ favoriteCount: "desc" }, { createdAt: "asc" }, { id: "asc" }],
    select: {
      storageKey: true,
      mimeType: true,
      width: true,
      height: true,
      altText: true,
      overlayText: true,
    },
  });
}

/** ベスト（シェア画像の元）だけを引く。シェア API はページ全体の集計を要らない。 */
export async function loadWrapBest(userId: string, edition: WrapEdition): Promise<WrapBestImage[]> {
  const images = await fetchWrapImages(userId, edition);
  return pickBest(images, WRAP_COLLAGE_MAX_IMAGES).map(toBestImage);
}

/**
 * 実績を数える締めの時刻＝締め日の終わり（その人の区切りで締め日の翌日が始まる時刻）。
 * ページとシェアの本文で皆勤賞の回数が食い違わないよう、どちらもこれで絞る。
 */
async function achievementsGrantedBefore(userId: string, edition: WrapEdition): Promise<Date> {
  return dayStart(await loadSchedule(userId), dayAfterCutoff(edition));
}

/** シェアの本文に載せる数字。 */
export async function loadWrapStats(userId: string, edition: WrapEdition): Promise<WrapStats> {
  const grantedBefore = await achievementsGrantedBefore(userId, edition);
  const [images, perfectKeys] = await Promise.all([
    fetchWrapImages(userId, edition),
    prisma.achievement.findMany({
      where: { userId, category: PERFECT_MONTH_CATEGORY, grantedAt: { lt: grantedBefore } },
      select: { key: true },
    }),
  ]);
  return summarizeStats(images, perfectKeys.map((a) => a.key), edition);
}

export async function loadWrapData(userId: string, edition: WrapEdition): Promise<WrapData> {
  const grantedBefore = await achievementsGrantedBefore(userId, edition);
  const [images, achievements, totalUsers, owner] = await Promise.all([
    fetchWrapImages(userId, edition),
    prisma.achievement.findMany({
      where: { userId, grantedAt: { lt: grantedBefore } },
      select: { key: true, category: true },
    }),
    prisma.user.count(),
    prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true } }),
  ]);
  // 登録日は JST の暦日（登録時はまだ日付の区切りを設定できないので。docs/features.md「日付の区切り」）。
  const startedOn = owner ? wrapStartedOn(jstCalendarDateOf(owner.createdAt), images) : null;

  const holderRows =
    achievements.length === 0
      ? []
      : await prisma.achievement.groupBy({
          by: ["key"],
          where: { key: { in: achievements.map((a) => a.key) } },
          _count: { _all: true },
        });
  const holders = new Map(holderRows.map((r) => [r.key, r._count._all]));

  return {
    stats: summarizeStats(images, achievements.map((a) => a.key), edition),
    heatmap: buildHeatmap(images, edition, startedOn),
    best: pickBest(images, WRAP_PAGE_BEST_COUNT).map(toBestImage),
    style: summarizeStyle(images),
    achievements: summarizeAchievements(achievements, holders, totalUsers),
  };
}

function toBestImage(i: WrapBestImage & Record<string, unknown>): WrapBestImage {
  return {
    id: i.id,
    storageKey: i.storageKey,
    thumbnailKey: i.thumbnailKey,
    overlayText: i.overlayText,
    altText: i.altText,
    width: i.width,
    height: i.height,
    favoriteCount: i.favoriteCount,
    position: i.position,
    size: i.size,
    blurDataUrl: i.blurDataUrl,
  };
}
