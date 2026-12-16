"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Sparkles } from "lucide-react";
import Link from "@/components/Link";
import { Button } from "@/components/ui/button";
import { LOCAL_KEYS } from "@/lib/storageKeys";
import { WRAP_OFFER_COOKIE, parseWrapOfferCookie } from "@/lib/wrap/offer";

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

/** この端末で確認済みの年（localStorage が使えない環境では null＝未確認扱い）。 */
function readSeenYear(): string | null {
  try {
    return localStorage.getItem(LOCAL_KEYS.wrapOfferSeen);
  } catch {
    return null;
  }
}

function markSeen(year: number): void {
  try {
    localStorage.setItem(LOCAL_KEYS.wrapOfferSeen, String(year));
  } catch {
    // 保存できない環境では、次の訪問でもう一度確認する（モーダルが余分に出るだけ）。
  }
}

/**
 * 「ふりかえりを作りませんか？」（root layout・ログイン中だけ描画）。出すのは次の2つの場合:
 * - ログイン直後: 対象かの判定はログインのコールバックが済ませ、Cookie に年を入れて渡す（ログインのたびに出す）。
 * - 端末ごとの最初の訪問: ログインは最長92日続き、ログインしたままの人はログイン直後のモーダルをほぼ見ないため。
 *   案内の期間の年（invitingYear）をまだこの端末で確認していなければ、対象かを API に1回だけ聞く。
 *   聞いた年は対象でなくても記録して、二度と聞かない（訪問のたびに API を呼ばないように）。
 * どちらも着地した最初のページでだけ判定する（遷移のたびに読み直さない）。
 */
export function WrapOfferModal({ invitingYear }: { invitingYear: number | null }) {
  const pathname = usePathname();
  const [year, setYear] = useState<number | null>(null);

  useEffect(() => {
    // ふりかえりのページにいるときは、その画面の作成ボタン・ページと重なるので出さない。
    const onWrapPage = pathname.startsWith("/wrap/");

    const cookie = readCookie(WRAP_OFFER_COOKIE);
    if (cookie !== null) {
      // 読んだらすぐ消す＝リロード・次のページで出し直さない。
      document.cookie = `${WRAP_OFFER_COOKIE}=; Max-Age=0; path=/`;
      const fromLogin = parseWrapOfferCookie(cookie);
      if (fromLogin !== null) {
        markSeen(fromLogin);
        // Cookie（外部状態）を一度だけ読んで反映する。cascading render の誤検知のため無効化。
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (!onWrapPage) setYear(fromLogin);
        return;
      }
    }

    if (invitingYear === null || readSeenYear() === String(invitingYear)) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch("/api/v1/wrap/offer", { signal: controller.signal });
        if (!res.ok) return; // 失敗したら記録しない（次の訪問でもう一度聞く）
        const { year: offered } = (await res.json()) as { year: number | null };
        markSeen(invitingYear);
        if (offered !== null && !onWrapPage) setYear(offered);
      } catch {
        // 中断・通信失敗は記録しない（次の訪問でもう一度聞く）。
      }
    })();
    return () => controller.abort();
    // 着地した最初のページでだけ判定する（遷移のたびに読み直さない）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (year === null) return null;
  const close = () => setYear(null);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center"
      onClick={close}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="wrap-offer-title"
        className="w-full max-w-sm rounded-t-2xl bg-background p-6 text-center shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-brand/15">
          <Sparkles className="h-6 w-6 text-brand" />
        </div>
        <p id="wrap-offer-title" className="text-base font-bold">
          {year} 年をふりかえりませんか？
        </p>
        <div className="mt-5 flex flex-col gap-2">
          <Link href={`/wrap/${year}`} onClick={close}>
            <Button className="h-11 w-full gap-2 bg-brand text-brand-foreground hover:bg-brand/90">
              <Sparkles className="h-4 w-4" />
              ふりかえりを作る
            </Button>
          </Link>
          <Button variant="ghost" className="w-full" onClick={close}>
            あとで
          </Button>
        </div>
      </div>
    </div>
  );
}
