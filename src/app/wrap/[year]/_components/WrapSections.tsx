import Link from "@/components/Link";
import { Images, CalendarDays, ChevronRight, Flame, Crown, Palette, SmilePlus, Trophy } from "lucide-react";
import type { ReactNode } from "react";
import { ThumbnailImage } from "@/components/gallery/ThumbnailImage";
import { ReactionOverlay } from "@/components/reaction/ReactionOverlay";
import { AchievementIcon } from "@/components/achievements/AchievementIcon";
import {
  ARRANGEMENT_LABELS,
  COLOR_LABELS,
  FONT_LABELS,
  POSITION_LABELS,
} from "@/types";
import { heatLevel, type HeatmapMonth, type WrapAchievements, type WrapStats, type WrapStyle } from "@/lib/wrap/summary";
import type { WrapBestImage } from "@/lib/wrap/load.server";

function Section({
  title,
  icon,
  children,
  action,
  className = "",
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
  /** 見出しの右端に置くリンク等。 */
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border bg-card p-4 sm:p-5 ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold">
          {icon}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** 見出しの右端に置く、関連ページへのリンク（カレンダー・実績）。 */
function SectionLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground hover:underline"
    >
      {label}
      <ChevronRight className="h-3.5 w-3.5" />
    </Link>
  );
}

function StatTile({
  icon,
  label,
  value,
  unit,
  className = "",
}: {
  icon: ReactNode;
  label: string;
  value: number;
  unit: string;
  className?: string;
}) {
  return (
    <div className={`flex flex-col items-center justify-center rounded-xl bg-muted/60 px-2 py-3 text-center ${className}`}>
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        {icon}
        {label}
      </span>
      <span className="mt-1 text-2xl font-bold tabular-nums">
        {value.toLocaleString("ja-JP")}
        <span className="ml-0.5 text-sm font-medium">{unit}</span>
      </span>
    </div>
  );
}

export function StatsSection({ stats }: { stats: WrapStats }) {
  return (
    <Section title="あなたの記録" icon={<Images className="h-5 w-5 text-brand" />}>
      {/* 5つ。スマホは2列で、最後の1つ（リアクション）を横いっぱいにして空きマスを作らない。 */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <StatTile icon={<Images className="h-3.5 w-3.5" />} label="投稿" value={stats.postCount} unit="枚" />
        <StatTile icon={<CalendarDays className="h-3.5 w-3.5" />} label="投稿した日" value={stats.postedDays} unit="日" />
        <StatTile icon={<Flame className="h-3.5 w-3.5" />} label="最長連続" value={stats.longestStreak} unit="日" />
        <StatTile icon={<Crown className="h-3.5 w-3.5" />} label="皆勤賞" value={stats.perfectMonths} unit="回" />
        <StatTile
          icon={<SmilePlus className="h-3.5 w-3.5" />}
          label="獲得したリアクション"
          value={stats.reactionCount}
          unit="件"
          className="col-span-2 sm:col-span-1"
        />
      </div>
    </Section>
  );
}

// 投稿した日・しなかった日がひと目で分かるよう、0 枚と 1 枚の差は大きく取る。1〜3枚以上の差は、
// よく見れば分かる程度に抑える（多い日を目立たせるより、続けて投稿したことが見えるほうを優先）。
const HEAT_CLASSES = ["bg-muted", "bg-brand/70", "bg-brand/85", "bg-brand"] as const;

export function HeatmapSection({ heatmap, calendarHref }: { heatmap: HeatmapMonth[]; calendarHref: string }) {
  return (
    <Section
      title="投稿の記録"
      icon={<CalendarDays className="h-5 w-5 text-brand" />}
      action={<SectionLink href={calendarHref} label="カレンダー" />}
    >
      <div className="space-y-[3px]">
        {heatmap.map((m) => (
          <div key={m.ym} className="flex items-center gap-1.5">
            <span className="w-7 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">
              {m.month}月
            </span>
            <div className="grid flex-1 grid-cols-[repeat(31,minmax(0,1fr))] gap-[2px]">
              {m.days.map((d) => (
                <span
                  key={d.day}
                  title={d.outside ? undefined : `${m.month}/${d.day} ${d.count}枚`}
                  className={`aspect-square rounded-[2px] ${
                    d.outside ? "border border-dashed border-muted-foreground/20" : HEAT_CLASSES[heatLevel(d.count)]
                  }`}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
        <span>0</span>
        {HEAT_CLASSES.map((c) => (
          <span key={c} className={`h-2.5 w-2.5 rounded-[2px] ${c}`} />
        ))}
        <span>3枚+</span>
      </div>
    </Section>
  );
}

export function BestSection({
  best,
  publicUrlBase,
  userSeg,
}: {
  best: WrapBestImage[];
  publicUrlBase: string;
  userSeg: string;
}) {
  return (
    <Section title="人気の投稿" icon={<SmilePlus className="h-5 w-5 text-brand" />}>
      <div className="grid grid-cols-2 gap-2">
        {best.map((b, i) => (
          <Link
            key={b.id}
            href={`/u/${userSeg}/status/${b.id}`}
            className="group relative block overflow-hidden rounded-xl bg-muted"
          >
            {/* 一覧グリッド（/public 等）と同じく、文字の位置・大きさに合わせて切り抜く（文字が見えるように）。 */}
            <ThumbnailImage
              src={`${publicUrlBase}/${b.storageKey}`}
              alt={b.altText || b.overlayText}
              position={b.position}
              size={b.size}
              blurDataUrl={b.blurDataUrl}
              className="transition-opacity group-hover:opacity-90"
            />
            <span className="absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-xs font-bold text-white">
              {i + 1}
            </span>
            {/* リアクション数は一覧グリッド（/public 等）と同じ表示にする。 */}
            <ReactionOverlay count={b.favoriteCount} />
          </Link>
        ))}
      </div>
    </Section>
  );
}

function label(map: Record<string, string>, value: string): string {
  return map[value] ?? value;
}

function StyleRow({ name, value, share }: { name: string; value: string; share: number }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="text-muted-foreground">{name}</span>
      <span className="font-medium">
        {value}
        <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">{Math.round(share * 100)}%</span>
      </span>
    </div>
  );
}

export function StyleSection({ style }: { style: WrapStyle }) {
  return (
    <Section title="よく使ったスタイル" icon={<Palette className="h-5 w-5 text-brand" />}>
      <div className="divide-y">
        <StyleRow name="書体" value={label(FONT_LABELS, style.font.value)} share={style.font.share} />
        <StyleRow name="色" value={label(COLOR_LABELS, style.color.value)} share={style.color.share} />
        <StyleRow name="位置" value={label(POSITION_LABELS, style.position.value)} share={style.position.share} />
        <StyleRow
          name="アレンジ"
          value={label(ARRANGEMENT_LABELS, style.arrangement.value)}
          share={style.arrangement.share}
        />
      </div>
    </Section>
  );
}

/** 取得率の表示。0.1% 未満は丸めると 0% に見えるので下限で出す。 */
function formatRate(rate: number): string {
  const pct = rate * 100;
  if (pct < 0.1) return "0.1%未満";
  return pct < 10 ? `${pct.toFixed(1)}%` : `${Math.round(pct)}%`;
}

export function AchievementsSection({
  achievements,
  achievementsHref,
}: {
  achievements: WrapAchievements;
  achievementsHref: string;
}) {
  return (
    <Section
      title="獲得した実績"
      icon={<Trophy className="h-5 w-5 text-brand" />}
      action={<SectionLink href={achievementsHref} label="実績" />}
    >
      <p className="text-sm">
        <span className="text-2xl font-bold tabular-nums">{achievements.total}</span>
        <span className="ml-1">個</span>
        <span className="ml-2 text-xs text-muted-foreground">
          金 {achievements.gold}・銀 {achievements.silver}
        </span>
      </p>
      {achievements.rarest.length > 0 && (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-muted-foreground">レアな実績</p>
          {achievements.rarest.map((a) => (
            <div key={a.key} className="flex items-center gap-3 rounded-xl bg-muted/60 p-3">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  a.rank === "gold"
                    ? "bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300"
                    : "bg-slate-200 text-slate-600 dark:bg-slate-500/20 dark:text-slate-300"
                }`}
              >
                <AchievementIcon name={a.icon} className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">{a.title}</p>
                <p className="text-xs text-muted-foreground">取得率 {formatRate(a.rate)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}
