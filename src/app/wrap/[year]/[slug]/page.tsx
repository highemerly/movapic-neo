/**
 * 年のふりかえり（Wrap）のページ（/wrap/[year]/[slug]）。
 *
 * URL を知っている人なら誰でも見られる（ログイン不要）。slug は推測できない乱数で、本人が
 * 共有しない限り誰にも知られない。検索エンジンには載せない（noindex）。
 * 中身は表示のたびに締め日までの公開投稿から計算する（取り下げ・削除した写真は出ない）。
 * 仕様は docs/features.md「年のふりかえり（Wrap）」。
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/Link";
import { Sparkles } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getAvatarUrl } from "@/lib/avatar";
import prisma from "@/lib/db";
import { getHomeServer } from "@/lib/auth/serverPolicy";
import { userPathSegment } from "@/lib/userHandle";
import { getPublicUrlBase } from "@/lib/storage/storage";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { Footer } from "@/components/Footer";
import { PageContainer } from "@/components/PageContainer";
import { RetryImg } from "@/components/RetryImg";
import { Button } from "@/components/ui/button";
import { getWrapEdition, isWrapOpen, wrapPeriodLabel } from "@/lib/wrap/config";
import { isValidWrapSlug } from "@/lib/wrap/slug";
import { loadWrapData, loadWrapTopImage } from "@/lib/wrap/load.server";
import { buildOgImage, DEFAULT_OG_IMAGE } from "@/lib/ogImage";
import { appUrl } from "@/lib/wrap/share.server";
import {
  AchievementsSection,
  BestSection,
  HeatmapSection,
  StatsSection,
  StyleSection,
} from "../_components/WrapSections";
import { DeleteWrapButton, WrapOwnerActions } from "../_components/WrapOwnerActions";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ year: string; slug: string }> };

async function findWrap(year: string, slug: string) {
  const edition = getWrapEdition(year);
  if (!edition || !isValidWrapSlug(slug)) return null;
  const wrap = await prisma.wrap.findUnique({
    where: { slug },
    select: {
      year: true,
      userId: true,
      user: {
        select: {
          username: true,
          displayName: true,
          avatarUrl: true,
          instance: { select: { domain: true, type: true } },
        },
      },
    },
  });
  // 別の年の URL に付け替えて開けないようにする（slug は年をまたいで一意だが、年も一致させる）。
  if (!wrap || wrap.year !== edition.year) return null;
  return { edition, wrap };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { year, slug } = await params;
  const found = await findWrap(year, slug);
  const robots = { index: false, follow: false };
  if (!found) return { robots };
  const { edition, wrap } = found;
  const name = wrap.user.displayName || wrap.user.username;
  const title = `${name} の #SHAMEZO${edition.year}`;
  const description = `${name} さんの${edition.year}年のふりかえり（${wrapPeriodLabel(edition)}の記録）`;
  // OG/Twitter カードのタイトルはサービス名まで含める（X は og:site_name を出さないため。画像詳細と同じ）。
  const cardTitle = `${title} | SHAMEZO`;

  // リンクのプレビュー画像は人気の投稿の1位。AVIF は X が読めないのでプロキシで WebP にする（buildOgImage）。
  // 公開投稿が無くなっていたら既定のカード画像。
  const top = await loadWrapTopImage(wrap.userId, edition);
  const ogImage = top
    ? buildOgImage({
        url: `${getPublicUrlBase()}/${top.storageKey}`,
        mimeType: top.mimeType,
        alt: top.altText || top.overlayText,
        width: top.width,
        height: top.height,
      })
    : DEFAULT_OG_IMAGE;

  return {
    title,
    description,
    // URL を知っている人だけに見せるページなので検索には載せない。リンクのプレビュー（OGP）は
    // 本人がシェアしたときのためのもので、noindex とは別に出す。
    robots,
    openGraph: {
      type: "website",
      siteName: "SHAMEZO",
      locale: "ja_JP",
      title: cardTitle,
      description,
      url: `${appUrl()}/wrap/${edition.year}/${slug}`,
      images: [ogImage],
    },
    twitter: {
      card: "summary_large_image",
      title: cardTitle,
      description,
      images: [ogImage.url],
    },
  };
}

export default async function WrapPage({ params }: Props) {
  const { year, slug } = await params;
  const found = await findWrap(year, slug);
  if (!found) notFound();
  const { edition, wrap } = found;

  const [viewer, data] = await Promise.all([getCurrentUser(), loadWrapData(wrap.userId, edition)]);
  const isOwner = viewer?.id === wrap.userId;
  // 受付の期限を過ぎたら、他の人に「あなたも作成してみる」を出さない（押しても作れないため）。
  const open = isWrapOpen(edition, new Date());
  const owner = wrap.user;
  const userSeg = userPathSegment(owner.username, owner.instance.domain, getHomeServer());

  return (
    <>
      <SiteHeader
        user={
          viewer
            ? {
                username: viewer.username,
                instanceDomain: viewer.instance.domain,
                avatarUrl: getAvatarUrl(viewer.avatarUrl),
              }
            : null
        }
      />
      {/* ユーザーページ（写真・カレンダー・実績）と同じ幅。PC はセクションを2列に並べる。 */}
      <PageContainer width="6xl">
        <header className="mb-4 rounded-2xl border bg-gradient-to-br from-brand/15 via-background to-background p-5 text-center">
          {/* タイトルはシェア画像・本文のハッシュタグと揃える。 */}
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">#SHAMEZO{edition.year}</h1>
          <Link href={`/u/${userSeg}`} className="mt-4 inline-flex items-center gap-3 hover:underline">
            {owner.avatarUrl && (
              <RetryImg
                src={getAvatarUrl(owner.avatarUrl) ?? owner.avatarUrl}
                alt=""
                className="h-12 w-12 rounded-full"
              />
            )}
            <span className="text-lg font-bold">{owner.displayName || owner.username}</span>
          </Link>
          <p className="mt-2 text-xs text-muted-foreground">{wrapPeriodLabel(edition)}の記録</p>
          {isOwner && viewer && (
            <div className="mx-auto mt-4 max-w-md">
              <WrapOwnerActions
                year={edition.year}
                serverName={viewer.instance.domain}
                instanceType={viewer.instance.type}
              />
            </div>
          )}
        </header>

        <div className="space-y-4">
          <StatsSection stats={data.stats} />
          {/* PC は左に人気の投稿（6枚）、右に残りの3つを縦に積む。高さの近い組み合わせにして、
              片側だけ空白が残らないようにする。人気の投稿が無ければ1列のまま。 */}
          <div className={`grid gap-4 ${data.best.length > 0 ? "md:grid-cols-2 md:items-start" : ""}`}>
            {data.best.length > 0 && (
              <BestSection best={data.best} publicUrlBase={getPublicUrlBase()} userSeg={userSeg} />
            )}
            <div className="space-y-4">
              <HeatmapSection heatmap={data.heatmap} calendarHref={`/u/${userSeg}/calendar`} />
              {data.style && <StyleSection style={data.style} />}
              <AchievementsSection achievements={data.achievements} achievementsHref={`/u/${userSeg}/achievements`} />
            </div>
          </div>
        </div>

        {isOwner ? (
          <div className="mt-8 text-center">
            <DeleteWrapButton year={edition.year} afterDeleteHref={`/u/${userSeg}`} canRecreate={open} />
          </div>
        ) : open ? (
          <div className="mt-8 text-center">
            <Link href={`/wrap/${edition.year}`}>
              <Button size="lg" className="h-12 gap-2 bg-brand px-8 text-brand-foreground hover:bg-brand/90">
                <Sparkles className="h-5 w-5" />
                あなたも作成してみる
              </Button>
            </Link>
          </div>
        ) : null}
        <Footer />
      </PageContainer>
    </>
  );
}
