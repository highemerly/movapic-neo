/**
 * 年のふりかえり（Wrap）の入口（/wrap/[year]）。
 * - 未ログイン: ログインへ（戻り先はここ）。
 * - 作成済み: 自分のページ（/wrap/[year]/[slug]）へ転送。
 * - 未作成: 作成ボタン。押すと URL が決まり、その URL を知っている人だけが見られるページになる。
 *   受付の期限（closesAt）を過ぎたら作成ボタンは出さない。
 *
 * 他の人のページの「あなたも作成してみる」もここに来る。仕様は docs/features.md「年のふりかえり（Wrap）」。
 */

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Link from "@/components/Link";
import { ImagePlus } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getAvatarUrl } from "@/lib/avatar";
import prisma from "@/lib/db";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { Footer } from "@/components/Footer";
import { PageContainer } from "@/components/PageContainer";
import { Button } from "@/components/ui/button";
import { getWrapEdition, isWrapOpen, wrapPeriodLabel } from "@/lib/wrap/config";
import { hasWrapPosts } from "@/lib/wrap/load.server";
import { CreateWrapButton } from "./_components/CreateWrapButton";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const edition = getWrapEdition((await params).year);
  return {
    title: edition ? `SHAMEZO ${edition.year} ふりかえり` : undefined,
    robots: { index: false, follow: false },
  };
}

export default async function WrapEntryPage({ params }: Props) {
  const { year } = await params;
  const edition = getWrapEdition(year);
  if (!edition) notFound();

  const user = await getCurrentUser();
  if (!user) {
    redirect(`/?reason=login_required&returnTo=${encodeURIComponent(`/wrap/${edition.year}`)}`);
  }

  const existing = await prisma.wrap.findUnique({
    where: { userId_year: { userId: user.id, year: edition.year } },
    select: { slug: true },
  });
  if (existing) redirect(`/wrap/${edition.year}/${existing.slug}`);

  const open = isWrapOpen(edition, new Date());
  const hasPosts = open && (await hasWrapPosts(user.id, edition));

  return (
    <>
      <SiteHeader
        user={{
          username: user.username,
          instanceDomain: user.instance.domain,
          avatarUrl: getAvatarUrl(user.avatarUrl),
        }}
      />
      <PageContainer width="2xl">
        <div className="mt-6 rounded-2xl border bg-gradient-to-br from-brand/15 via-background to-background p-6 text-center">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">#SHAMEZO{edition.year}</h1>
          <p className="mt-1 text-lg font-bold">ふりかえり</p>
          <p className="mt-3 text-xs text-muted-foreground">{wrapPeriodLabel(edition)}の記録</p>
          <div className="mt-6">
            {!open ? (
              <p className="text-sm text-muted-foreground">作成の受付は終了しました。</p>
            ) : hasPosts ? (
              <CreateWrapButton year={edition.year} />
            ) : (
              <>
                <p className="mb-4 text-sm text-muted-foreground">この期間の公開投稿がありません。</p>
                <Link href="/create">
                  <Button className="gap-2">
                    <ImagePlus className="h-4 w-4" />
                    写真を投稿する
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
        <Footer />
      </PageContainer>
    </>
  );
}
