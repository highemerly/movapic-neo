"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { parseApiError, formatErrorMessage } from "@/lib/errors/client";

/** 自分のふりかえりページを作り、できたページへ移る。 */
export function CreateWrapButton({ year }: { year: number }) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);

  const handleCreate = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const res = await fetch(`/api/v1/wrap/${year}`, { method: "POST" });
      if (!res.ok) {
        toast.error(formatErrorMessage(await parseApiError(res)));
        setCreating(false);
        return;
      }
      const { path } = (await res.json()) as { path: string };
      // 作成後は戻るボタンで作成画面に戻さない（戻っても既存のページへ転送されるだけ）。
      router.replace(path);
    } catch {
      toast.error("作成に失敗しました");
      setCreating(false);
    }
  };

  return (
    <Button
      size="lg"
      className="h-12 gap-2 bg-brand px-8 text-brand-foreground hover:bg-brand/90"
      onClick={handleCreate}
      disabled={creating}
    >
      {creating ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
      ふりかえりを作る
    </Button>
  );
}
