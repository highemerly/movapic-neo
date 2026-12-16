"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X, Loader2, Share2, ExternalLink, Download, ImageDown, Sun, Moon } from "lucide-react";
import { toast } from "sonner";
import { parseApiError, formatErrorMessage } from "@/lib/errors/client";
import { MastodonIcon } from "@/components/icons/MastodonIcon";
import { MisskeyIcon } from "@/components/icons/MisskeyIcon";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SegmentControl } from "@/components/SegmentControl";
import { useConfirm } from "@/components/providers/ConfirmProvider";
import { FONT_LABELS, VALID_FONTS, type FontFamily } from "@/types";

type Visibility = "public" | "unlisted" | "followers";
type Destination = "server" | "device";
type CollageTheme = "light" | "dark";

const VISIBILITY_OPTIONS: Visibility[] = ["public", "unlisted", "followers"];
const VISIBILITY_LABELS: Record<Visibility, string> = {
  public: "公開",
  unlisted: "非収載",
  followers: "フォロワー限定",
};

/** Misskey に「非収載」は無く「ホーム」が相当（送る値は unlisted のまま）。 */
function visibilityLabel(v: Visibility, instanceType: string): string {
  return v === "unlisted" && instanceType === "misskey" ? "ホーム" : VISIBILITY_LABELS[v];
}

const THEME_OPTIONS: CollageTheme[] = ["light", "dark"];
const THEME_LABELS: Record<CollageTheme, React.ReactNode> = {
  light: <><Sun className="h-4 w-4" />ライト</>,
  dark: <><Moon className="h-4 w-4" />ダーク</>,
};

/**
 * ふりかえりのシェアダイアログ。配色・書体を選び（月次画像と同じ選択肢）、プレビュー枠をタップして
 * 画像（人気の投稿の 2×2）を作り、本文と一緒に自分のサーバーへ投稿するか、端末の共有に回す。
 * 作りは月次画像の CollageShareDialog と同じ（配色・書体は焼き込むので、変えたら作り直す）。
 */
export function WrapShareDialog({
  year,
  serverName,
  instanceType,
  onClose,
}: {
  year: number;
  serverName: string;
  instanceType: string;
  onClose: () => void;
}) {
  const confirm = useConfirm();
  const [generating, setGenerating] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState<string>("");
  const [theme, setTheme] = useState<CollageTheme>("light");
  const [font, setFont] = useState<FontFamily>("hui-font");
  const [destination, setDestination] = useState<Destination>("server");
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [posting, setPosting] = useState(false);
  const [postedUrl, setPostedUrl] = useState<string | null>(null);
  const [canShareFiles, setCanShareFiles] = useState(false);
  const blobRef = useRef<Blob | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  // 閉じたら生成中のリクエストを止める。
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    // Web Share（ファイル）対応判定（CollageShareDialog と同じ: share があれば基本的に出す）。
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        let ok = true;
        if (typeof navigator.canShare === "function") {
          const probe = new File([new Blob(["0"])], "probe.jpg", { type: "image/jpeg" });
          ok = navigator.canShare({ files: [probe] });
        }
        // 端末機能の一度きりの判定（外部環境の同期）。cascading render の誤検知のため無効化。
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (ok) setCanShareFiles(true);
      }
    } catch {
      /* 非対応環境は無視 */
    }
    return () => {
      controllerRef.current?.abort();
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const handleGenerate = useCallback(async () => {
    if (generating) return;
    setGenerating(true);
    controllerRef.current = new AbortController();
    try {
      const res = await fetch(`/api/v1/post/wrap/${year}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme, font }),
        signal: controllerRef.current.signal,
      });
      if (!res.ok) {
        toast.error(formatErrorMessage(await parseApiError(res)));
        return;
      }
      const blob = await res.blob();
      blobRef.current = blob;
      setCaption(decodeURIComponent(res.headers.get("X-Caption") ?? ""));
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = URL.createObjectURL(blob);
      setBlobUrl(objectUrlRef.current);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      toast.error("画像の生成に失敗しました");
    } finally {
      setGenerating(false);
    }
  }, [year, theme, font, generating]);

  // 配色・書体は生成時に焼き込むため、変えたら生成済みプレビューを捨てて再生成を促す
  // （CollageShareDialog と同じ。破棄は updater ではなくここで行う＝StrictMode の二重実行で2回 revoke しない）。
  const discardPreview = useCallback(() => {
    blobRef.current = null;
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setBlobUrl(null);
  }, []);

  // 生成前は確認不要（捨てるものが無い）。生成後は黙って消えると作り直しに気づけないため確認する。
  const confirmDiscard = useCallback(async () => {
    if (!blobRef.current) return true;
    return confirm({
      title: "画像を作り直しますか？",
      description: "配色・書体は画像に焼き込まれるため、変更すると生成済みの画像は破棄されます。",
      confirmText: "作り直す",
    });
  }, [confirm]);

  const handleThemeChange = useCallback(
    (next: CollageTheme) => {
      if (next === theme) return;
      void (async () => {
        if (!(await confirmDiscard())) return;
        setTheme(next);
        discardPreview();
      })();
    },
    [theme, confirmDiscard, discardPreview]
  );

  const handleFontChange = useCallback(
    (next: FontFamily) => {
      if (next === font) return;
      void (async () => {
        if (!(await confirmDiscard())) return;
        setFont(next);
        discardPreview();
      })();
    },
    [font, confirmDiscard, discardPreview]
  );

  const handlePostServer = async () => {
    if (!blobRef.current || posting) return;
    setPosting(true);
    try {
      const form = new FormData();
      form.append("image", blobRef.current, "wrap.jpg");
      form.append("visibility", visibility);
      const res = await fetch(`/api/v1/post/wrap/${year}`, { method: "POST", body: form });
      if (!res.ok) {
        toast.error(formatErrorMessage(await parseApiError(res)));
        return;
      }
      const d = await res.json().catch(() => ({}));
      if (!d.success) {
        toast.error("投稿に失敗しました");
        return;
      }
      toast.success("投稿しました");
      setPostedUrl(d.postUrl ?? "");
    } catch {
      toast.error("投稿に失敗しました");
    } finally {
      setPosting(false);
    }
  };

  const handleShareDevice = async () => {
    if (!blobRef.current) return;
    const file = new File([blobRef.current], `shamezo-${year}.jpg`, { type: "image/jpeg" });
    try {
      if (typeof navigator.canShare === "function" && !navigator.canShare({ files: [file] })) {
        toast.error("この端末では画像を共有できません");
        return;
      }
      await navigator.share({ files: [file], text: caption });
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error("共有に失敗しました");
    }
  };

  const destinationOptions: Destination[] = canShareFiles ? ["server", "device"] : ["server"];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-background p-4 shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-bold">
            <Share2 className="h-4 w-4" />
            ふりかえりをシェア
          </h3>
          <button
            onClick={onClose}
            className="-m-1.5 rounded p-2.5 text-muted-foreground hover:bg-muted"
            aria-label="閉じる"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 見た目のオプション（生成前に選ぶ・生成後に変えるとプレビューを破棄して作り直しを促す） */}
        {postedUrl === null && (
          <div className="mb-5 space-y-3">
            <div className="space-y-2">
              <Label>配色</Label>
              <SegmentControl
                value={theme}
                options={THEME_OPTIONS}
                onChange={handleThemeChange}
                disabled={generating || posting}
                renderOption={(t) => (
                  <span className="flex items-center justify-center gap-1.5">{THEME_LABELS[t]}</span>
                )}
              />
            </div>
            <div className="space-y-2">
              <Label>書体</Label>
              <SegmentControl
                value={font}
                options={VALID_FONTS}
                onChange={handleFontChange}
                disabled={generating || posting}
                renderOption={(f) => (
                  // 見本画像は OptionsPanel・月次画像のダイアログと共用。
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/fonts/${f}.png`} alt={FONT_LABELS[f]} className="mx-auto h-5 object-contain dark:invert" />
                )}
              />
            </div>
          </div>
        )}

        {/* プレビュー枠（生成前は枠自体が「画像を生成」ボタン） */}
        {blobUrl ? (
          <div className="mb-3 overflow-hidden rounded-lg border bg-muted/30">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={blobUrl} alt={`#SHAMEZO${year} のふりかえり画像`} className="h-auto w-full" />
          </div>
        ) : (
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="mb-3 flex min-h-[200px] w-full items-center justify-center rounded-lg border border-dashed bg-muted/30 px-6 text-center transition-colors hover:bg-muted/50 disabled:opacity-70"
          >
            {generating ? (
              <span className="flex flex-col items-center gap-2 text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin" />
                <span className="text-xs">画像を生成中…</span>
              </span>
            ) : (
              <span className="flex flex-col items-center gap-1.5 text-muted-foreground">
                <ImageDown className="h-6 w-6" />
                <span className="text-sm font-medium text-foreground">人気の投稿を1枚の画像にします</span>
                <span className="text-xs">タップして画像を生成</span>
              </span>
            )}
          </button>
        )}

        {caption && postedUrl === null && (
          <p className="mb-4 whitespace-pre-wrap break-all rounded-lg bg-muted/50 p-3 text-xs">{caption}</p>
        )}

        {postedUrl !== null ? (
          <div className="space-y-3">
            <p className="text-center text-sm text-muted-foreground">投稿しました。</p>
            {postedUrl && (
              <a
                href={postedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-md border py-2 text-sm hover:bg-muted"
              >
                <ExternalLink className="h-4 w-4" />
                投稿を開く
              </a>
            )}
            <Button variant="outline" className="w-full" onClick={onClose}>
              閉じる
            </Button>
          </div>
        ) : blobUrl ? (
          <div className="space-y-4">
            {destinationOptions.length > 1 && (
              <div className="space-y-2">
                <Label>シェア方法</Label>
                <SegmentControl
                  value={destination}
                  options={destinationOptions}
                  onChange={setDestination}
                  disabled={posting}
                  renderOption={(d) => (
                    <span className="flex items-center justify-center gap-1.5">
                      {d === "server" ? (
                        <>
                          {instanceType === "misskey" ? (
                            <MisskeyIcon className="h-4 w-4 text-[#86b300]" />
                          ) : (
                            <MastodonIcon className="h-4 w-4 text-[#6364ff]" />
                          )}
                          投稿する
                        </>
                      ) : (
                        <>
                          <Download className="h-4 w-4" />
                          端末で共有
                        </>
                      )}
                    </span>
                  )}
                />
              </div>
            )}

            {destination === "server" ? (
              <>
                <div className="space-y-2">
                  <Label>公開範囲</Label>
                  <SegmentControl
                    value={visibility}
                    options={VISIBILITY_OPTIONS}
                    onChange={setVisibility}
                    disabled={posting}
                    size="xs"
                    renderOption={(v) => visibilityLabel(v, instanceType)}
                  />
                </div>
                <Button
                  className="w-full gap-1.5 bg-brand text-brand-foreground hover:bg-brand/90"
                  onClick={handlePostServer}
                  disabled={posting}
                >
                  {posting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      投稿中…
                    </>
                  ) : (
                    <>
                      <Share2 className="h-4 w-4" />
                      {serverName}へ投稿する
                    </>
                  )}
                </Button>
              </>
            ) : (
              <Button className="w-full gap-1.5" onClick={handleShareDevice}>
                <Share2 className="h-4 w-4" />
                共有する
              </Button>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
