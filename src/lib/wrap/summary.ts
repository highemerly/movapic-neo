/**
 * 年のふりかえり（Wrap）の集計（純粋・DB 非依存）。DB からの読み出しは load.server.ts。
 *
 * 日は記録日（Image.postDate）で数える。カレンダー・連続投稿と同じ「その人の日」にするため。
 */

import {
  addDays,
  dayOfMonth,
  daysBetween,
  lastDayOfYm,
  postDateOfYmDay,
  type PostDate,
} from "@/lib/dayClock";
import { countRanks, resolveAchievement } from "@/lib/achievements/catalog";
import { PERFECT_MONTH_CATEGORY } from "@/lib/achievements/perfectMonth";
import { MONTH_DAYS_CATEGORY, withoutAbsorbedMonthDays } from "@/lib/achievements/monthDays";
import type { AchievementRank } from "@/lib/achievements/catalog";
import { wrapFirstDay, wrapMonths, type WrapEdition } from "./config";

/** 集計に使う投稿の列（公開・取り下げられていない、期間内のもの）。 */
export interface WrapImageRow {
  id: string;
  postDate: PostDate;
  createdAt: Date;
  font: string;
  color: string;
  position: string;
  arrangement: string;
  season: string | null;
  favoriteCount: number;
}

export interface WrapStats {
  postCount: number;
  postedDays: number;
  longestStreak: number;
  /** 皆勤賞（👑）を取った月の数。 */
  perfectMonths: number;
  /**
   * 期間内の公開投稿が受け取ったリアクションの合計。favoriteCount（オーナー側とサービスのリアクションを
   * 合わせた表示用の合計・docs/favorite.md）を足す＝写真ごとの表示・人気の投稿の並び順と同じ数え方。
   */
  reactionCount: number;
}

/** 期間内の連続投稿の最長日数。期間の外の日は呼び出し側で落としておく。 */
export function longestStreak(dates: Iterable<PostDate>): number {
  const sorted = [...new Set(dates)].sort();
  let best = 0;
  let run = 0;
  let prev: PostDate | null = null;
  for (const d of sorted) {
    run = prev !== null && daysBetween(prev, d) === 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = d;
  }
  return best;
}

/**
 * 皆勤賞の実績キー（perfect-month:YYYY-MM）のうち、期間に丸ごと入る月のものの数。
 * 締め日を含む月（2026 年なら12月）は数えない。月末に取れても、締め日の後の投稿で取ったものなので。
 */
export function countPerfectMonths(keys: Iterable<string>, edition: WrapEdition): number {
  const months = new Set(wrapMonths(edition).filter((ym) => lastDayOfYm(ym) <= edition.cutoff));
  const prefix = `${PERFECT_MONTH_CATEGORY}:`;
  let n = 0;
  for (const k of keys) {
    if (k.startsWith(prefix) && months.has(k.slice(prefix.length))) n++;
  }
  return n;
}

export function summarizeStats(
  images: ReadonlyArray<Pick<WrapImageRow, "postDate" | "favoriteCount">>,
  achievementKeys: Iterable<string>,
  edition: WrapEdition
): WrapStats {
  const days = new Set(images.map((i) => i.postDate));
  return {
    postCount: images.length,
    postedDays: days.size,
    longestStreak: longestStreak(days),
    perfectMonths: countPerfectMonths(achievementKeys, edition),
    reactionCount: images.reduce((sum, i) => sum + i.favoriteCount, 0),
  };
}

/** カレンダーの1日。after-cutoff は締め日の後（集計の外）。 */
export interface HeatmapDay {
  day: number;
  count: number;
  /**
   * 集計の外の日（始めた日より前・締め日より後）。点線の枠で出す。始めた日より前を「投稿しなかった日」
   * と同じ灰色にすると、途中から始めた人がさぼったように見えるため。
   */
  outside: boolean;
}

export interface HeatmapMonth {
  ym: string;
  month: number;
  days: HeatmapDay[];
}

/**
 * 月ごとに1行、その月の日数ぶんのセル。firstMonth から締め日の月まで。
 * startedOn（その人が始めた日）より前の日は集計の外にする。
 */
export function buildHeatmap(
  images: ReadonlyArray<Pick<WrapImageRow, "postDate">>,
  edition: WrapEdition,
  startedOn: PostDate | null
): HeatmapMonth[] {
  const counts = new Map<PostDate, number>();
  for (const i of images) counts.set(i.postDate, (counts.get(i.postDate) ?? 0) + 1);
  return wrapMonths(edition).map((ym) => {
    const last = dayOfMonth(lastDayOfYm(ym));
    const days: HeatmapDay[] = [];
    for (let day = 1; day <= last; day++) {
      const d = postDateOfYmDay(ym, day);
      const outside = d > edition.cutoff || (startedOn !== null && d < startedOn);
      days.push({ day, count: counts.get(d) ?? 0, outside });
    }
    return { ym, month: Number(ym.slice(5, 7)), days };
  });
}

/**
 * その人が始めた日＝登録日と、期間内の最初の投稿の記録日の早いほう。
 * 投稿も見るのは、登録日より前の記録日の投稿があっても（データの移行など）、それを集計の外に隠さないため。
 */
export function wrapStartedOn(
  registeredOn: PostDate,
  images: ReadonlyArray<Pick<WrapImageRow, "postDate">>
): PostDate {
  let started = registeredOn;
  for (const i of images) if (i.postDate < started) started = i.postDate;
  return started;
}

/** セルの濃さ（0=投稿なし・1=1枚・2=2枚・3=3枚以上）。 */
export function heatLevel(count: number): 0 | 1 | 2 | 3 {
  return count <= 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : 3;
}

/**
 * リアクションの多い順に n 枚。同数は先に投稿したほうを上にする（後から投稿した写真ほど
 * リアクションが集まる時間が短く、同数なら早く集めたほうを上と見なす）。
 * favoriteCount はオーナー側とサービスのリアクションを合わせた表示用の合計（docs/favorite.md）。
 */
export function pickBest<T extends Pick<WrapImageRow, "favoriteCount" | "createdAt" | "id">>(
  images: ReadonlyArray<T>,
  n: number
): T[] {
  return [...images]
    .sort(
      (a, b) =>
        b.favoriteCount - a.favoriteCount ||
        a.createdAt.getTime() - b.createdAt.getTime() ||
        a.id.localeCompare(b.id)
    )
    .slice(0, n);
}

export interface TopChoice {
  value: string;
  /** 0〜1 の割合。 */
  share: number;
}

/** いちばん多い値とその割合。同数は先に現れた値（呼び出し側の並び順）。 */
export function topChoice(values: ReadonlyArray<string>): TopChoice | null {
  if (values.length === 0) return null;
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: [string, number] | null = null;
  for (const entry of counts) if (best === null || entry[1] > best[1]) best = entry;
  return { value: best![0], share: best![1] / values.length };
}

export interface WrapStyle {
  font: TopChoice;
  color: TopChoice;
  position: TopChoice;
  arrangement: TopChoice;
}

/**
 * よく使った書体・色・位置・アレンジ。シーズン投稿は数えない（シーズンはプリセットで見た目が
 * 決まり、本人が選んだ組み合わせではないため）。数えられる投稿が無ければ null。
 */
export function summarizeStyle(
  images: ReadonlyArray<Pick<WrapImageRow, "font" | "color" | "position" | "arrangement" | "season">>
): WrapStyle | null {
  const own = images.filter((i) => !i.season);
  if (own.length === 0) return null;
  return {
    font: topChoice(own.map((i) => i.font))!,
    color: topChoice(own.map((i) => i.color))!,
    position: topChoice(own.map((i) => i.position))!,
    arrangement: topChoice(own.map((i) => i.arrangement))!,
  };
}

/** ページに出すレアな実績の数。 */
export const WRAP_RAREST_COUNT = 2;

export interface WrapRareAchievement {
  key: string;
  title: string;
  icon: string;
  rank: AchievementRank;
  /** 0〜1。持っている人数 ÷ 登録ユーザー数。 */
  rate: number;
}

export interface WrapAchievements {
  total: number;
  gold: number;
  silver: number;
  /** 期間に取った実績のうち、持っている人の割合が低い順に最大 WRAP_RAREST_COUNT 個。 */
  rarest: WrapRareAchievement[];
}

/**
 * 期間に取った実績の数と、珍しいもの（持っている人の割合が低い順）。
 * 同じ月の上位に吸収された月間投稿日数は、実績タブと同じく数えない（withoutAbsorbedMonthDays）。
 * 珍しさの候補から月間投稿日数を外すのは、保有者数（holders）に吸収された人まで入っていて、
 * 実際より珍しくなく見えるため（/stats は吸収を引いているが、ここで同じ計算を持たないように外す）。
 */
export function summarizeAchievements(
  items: ReadonlyArray<{ key: string; category: string }>,
  holders: ReadonlyMap<string, number>,
  totalUsers: number
): WrapAchievements {
  const counted = withoutAbsorbedMonthDays([...items]);
  const { gold, silver } = countRanks(counted);
  const candidates: WrapRareAchievement[] = [];
  if (totalUsers > 0) {
    for (const it of counted) {
      if (it.category === MONTH_DAYS_CATEGORY) continue;
      const n = holders.get(it.key);
      if (!n) continue;
      const r = resolveAchievement(it.key, it.category);
      candidates.push({ key: it.key, title: r.title, icon: r.icon, rank: r.rank, rate: n / totalUsers });
    }
  }
  // 同率は金を上に（同じ珍しさなら難しいほうを見せる）。それも同じならキー順（表示を安定させる）。
  const rankOrder = (r: AchievementRank) => (r === "gold" ? 0 : 1);
  const rarest = candidates
    .sort((a, b) => a.rate - b.rate || rankOrder(a.rank) - rankOrder(b.rank) || a.key.localeCompare(b.key))
    .slice(0, WRAP_RAREST_COUNT);
  return { total: gold + silver, gold, silver, rarest };
}

/** 期間の記録日の範囲（両端を含む）。 */
export function wrapDateRange(edition: WrapEdition): { from: PostDate; to: PostDate } {
  return { from: wrapFirstDay(edition), to: edition.cutoff };
}

/** 締め日の翌日（実績の取得時刻の締めに使う）。 */
export function dayAfterCutoff(edition: WrapEdition): PostDate {
  return addDays(edition.cutoff, 1);
}

/**
 * シェアの本文。数字は投稿・日数・最長連続（とあれば👑）だけに絞る（全部載せると長く、
 * 残りはリンク先で見てもらう）。リンクは呼び出し側が末尾に付ける。
 */
export function buildWrapCaption(year: number, s: WrapStats): string {
  const lines = [
    `${year}年のSHAMEZOをふりかえりました`,
    `📷 ${s.postCount}枚・🗓️ ${s.postedDays}日投稿`,
    `🔥 最長${s.longestStreak}日連続` + (s.perfectMonths > 0 ? `・👑 皆勤賞${s.perfectMonths}回` : ""),
    `#SHAMEZO${year}`,
  ];
  return lines.join("\n");
}

/** シェア画像の末尾（サービス名・URL の上）に焼き込む一文。 */
export function buildCollageSummary(year: number, s: Pick<WrapStats, "postCount">): string {
  return `${year}年は${s.postCount.toLocaleString("ja-JP")}枚投稿しました`;
}

/**
 * シェア画像の代替テキスト。枚数は入れない（投稿が少ない人は4枚に満たず、並べた枚数と食い違うため）。
 */
export function buildWrapAltText(year: number): string {
  return `${year}年のSHAMEZOで人気だった投稿を並べた画像`;
}
