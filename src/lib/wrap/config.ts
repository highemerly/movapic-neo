import { addDays, asPostDate, dayStart, LATEST_CLOCK, ymOf, type PostDate } from "@/lib/dayClock";

/**
 * 年のふりかえり（Wrap）の回ごとの設定。仕様は docs/features.md「年のふりかえり（Wrap）」。
 *
 * 年ごとに締め日・案内の期間が違うため、回ごとに1行持つ（翌年はここに足すだけで、ページ・API は
 * year で引く）。
 */
export interface WrapEdition {
  year: number;
  /**
   * 集計の最初の月 "YYYY-MM"。2026 年はサービス開始（3月）から。カレンダーの行もこの月から並べる
   * （1〜2月の空の行を出すと、投稿しなかったように見えるため）。
   */
  firstMonth: string;
  /**
   * 締め日（記録日・この日を含む）。公開日より前に置いて、公開の前後に投稿した人の数字が見るたびに
   * 変わらないようにする（全員が同じ期間の記録になる）。
   */
  cutoff: PostDate;
  /**
   * 案内（ログイン直後のモーダル・ベルの通知）と作成の受付の期限（この時刻まで）。
   * 作成済みのページの閲覧・シェア・削除は期限の後もできる（シェア済みのリンクを切らないため）。
   */
  closesAt: Date;
}

const EDITIONS: readonly WrapEdition[] = [
  {
    year: 2026,
    firstMonth: "2026-03",
    cutoff: asPostDate("2026-12-15"),
    // 1/10 いっぱいまで。
    closesAt: new Date("2027-01-11T00:00:00+09:00"),
  },
];

/**
 * 案内（ログイン直後のモーダル・ベルの通知）を出す人の条件＝期間内の公開投稿の枚数の下限。
 * ページの作成は1枚からできる（案内だけ、まとめる中身がある程度ある人に絞る）。
 */
export const WRAP_INVITE_MIN_POSTS = 2;

/** URL の year（文字列でも可）から回を引く。無い年は null（ページは 404）。 */
export function getWrapEdition(year: number | string): WrapEdition | null {
  const y = typeof year === "number" ? year : /^\d{4}$/.test(year) ? Number(year) : NaN;
  return EDITIONS.find((e) => e.year === y) ?? null;
}

/**
 * 案内を始める時刻＝全員の締め日が終わった時刻（締め日の翌日 4:00 JST）。
 * 日の始まりは人によって違う（日付の区切り 0〜4 時）ので、全員共通の「いちばん遅い時計」で決める。
 * それより前に送ると、区切りの遅い人の締め日の深夜の投稿がまだ入っていない。
 */
export function wrapInviteStart(e: WrapEdition): Date {
  return dayStart(LATEST_CLOCK, addDays(e.cutoff, 1));
}

/** 案内を出す回（開始〜期限の間のもの）。複数あれば新しい年。 */
export function invitingWrapEdition(now: Date): WrapEdition | null {
  const t = now.getTime();
  const open = EDITIONS.filter(
    (e) => wrapInviteStart(e).getTime() <= t && isWrapOpen(e, now)
  );
  return open.length === 0 ? null : open.reduce((a, b) => (b.year > a.year ? b : a));
}

/** 作成を受け付けているか（期限の前か）。 */
export function isWrapOpen(e: WrapEdition, now: Date): boolean {
  return now.getTime() < e.closesAt.getTime();
}

/** 集計の最初の日（firstMonth の1日）。 */
export function wrapFirstDay(e: WrapEdition): PostDate {
  return asPostDate(`${e.firstMonth}-01`);
}

/** 集計に入る月 "YYYY-MM" の一覧（firstMonth から締め日の月まで）。 */
export function wrapMonths(e: WrapEdition): string[] {
  const last = ymOf(e.cutoff);
  const months: string[] = [];
  let y = Number(e.firstMonth.slice(0, 4));
  let m = Number(e.firstMonth.slice(5, 7));
  for (;;) {
    const ym = `${y}-${String(m).padStart(2, "0")}`;
    months.push(ym);
    if (ym >= last) break;
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return months;
}

/** 期間の表示（例: "2026年3月〜12月15日"）。 */
export function wrapPeriodLabel(e: WrapEdition): string {
  const firstMonth = Number(e.firstMonth.slice(5, 7));
  const cutMonth = Number(e.cutoff.slice(5, 7));
  const cutDay = Number(e.cutoff.slice(8, 10));
  return `${e.year}年${firstMonth}月〜${cutMonth}月${cutDay}日`;
}
