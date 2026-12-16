"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/providers/ConfirmProvider";
import { parseApiError, formatErrorMessage } from "@/lib/errors/client";
import { WrapShareDialog } from "./WrapShareDialog";

/**
 * ページの持ち主だけに出す操作（シェア）。リンクだけのコピーは置かない（シェアは本文・画像・リンクを
 * まとめて送るダイアログに一本化する）。
 */
export function WrapOwnerActions({
  year,
  serverName,
  instanceType,
}: {
  year: number;
  serverName: string;
  instanceType: string;
}) {
  const [sharing, setSharing] = useState(false);

  return (
    <>
      <Button
        className="w-full gap-1.5 bg-brand text-brand-foreground hover:bg-brand/90"
        onClick={() => setSharing(true)}
      >
        <Share2 className="h-4 w-4" />
        シェアする
      </Button>
      {sharing && (
        <WrapShareDialog
          year={year}
          serverName={serverName}
          instanceType={instanceType}
          onClose={() => setSharing(false)}
        />
      )}
    </>
  );
}

/** ページを消す（URL は無効になる）。消した後は自分のユーザーページへ。 */
export function DeleteWrapButton({
  year,
  afterDeleteHref,
  canRecreate,
}: {
  year: number;
  afterDeleteHref: string;
  /** 作成の受付中か。期限の後は作り直せないので、確認の文言で知らせる。 */
  canRecreate: boolean;
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    const ok = await confirm({
      title: "このページを削除しますか？",
      description: canRecreate
        ? "共有したリンクは開けなくなります。作り直すと別のリンクになります。"
        : "共有したリンクは開けなくなります。作成の受付は終了しているため、作り直せません。",
      confirmText: "削除する",
      destructive: true,
    });
    if (!ok) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/v1/wrap/${year}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error(formatErrorMessage(await parseApiError(res)));
        setDeleting(false);
        return;
      }
      toast.success("削除しました");
      router.replace(afterDeleteHref);
    } catch {
      toast.error("削除に失敗しました");
      setDeleting(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleDelete}
      disabled={deleting}
      className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive hover:underline disabled:opacity-50"
    >
      <Trash2 className="h-3.5 w-3.5" />
      このページを削除
    </button>
  );
}
