"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { SegmentControl } from "@/components/SegmentControl";
import { SettingToggleRow } from "@/components/SettingRow";
import { Label } from "@/components/ui/label";
import {
  DEFAULT_REMINDER_HOUR,
  REMINDER_HOURS,
  REMINDER_VISIBILITIES,
  type ReminderHour,
  type ReminderVisibility,
} from "@/lib/reminder/plan";
import { parseApiError, formatErrorMessage } from "@/lib/errors/client";
import { toastSaved, toastSettingsError } from "./settingsToast";

interface ReminderSelectorProps {
  initialHour: ReminderHour | null;
  initialVisibility: ReminderVisibility;
  /** Bot の acct（"pic"）。 */
  botAcct: string;
  /** Bot のプロフィールの URL（フォローしてもらうためのリンク）。 */
  botUrl: string | null;
}

const HOUR_OPTIONS = REMINDER_HOURS.map(String);
const VISIBILITY_LABELS: Record<ReminderVisibility, string> = {
  direct: "ダイレクト",
  unlisted: "返信（非収載）",
};

/**
 * 未投稿リマインダーのオン・オフ、時間帯、公開範囲。時間帯の今日に投稿が無ければ Bot がメンションを送る
 * （仕様は docs/features.md「未投稿リマインダー」）。オフは reminderHour = null。オンにすると
 * DEFAULT_REMINDER_HOUR で保存し、時間帯と公開範囲はオンのときだけ出す。
 *
 * ダイレクトを選んでいる間は必ず警告を出す: Mastodon の既定の通知ポリシーでは、フォローしていない
 * 相手からのダイレクトのメンションは「保留中の通知」に入り、気づかれないため。フォロー状態は判定しない。
 */
export function ReminderSelector({ initialHour, initialVisibility, botAcct, botUrl }: ReminderSelectorProps) {
  const router = useRouter();
  const [hour, setHour] = useState<ReminderHour | null>(initialHour);
  const [visibility, setVisibility] = useState<ReminderVisibility>(initialVisibility);
  const [isSaving, setIsSaving] = useState(false);

  const save = async (body: Record<string, unknown>, rollback: () => void) => {
    setIsSaving(true);
    try {
      const res = await fetch("/api/v1/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        rollback();
        throw new Error(formatErrorMessage(await parseApiError(res)));
      }
      toastSaved("settings-reminder");
      router.refresh();
    } catch (err) {
      toastSettingsError(err instanceof Error ? err.message : "保存に失敗しました");
    } finally {
      setIsSaving(false);
    }
  };

  const updateHour = (next: ReminderHour | null) => {
    if (next === hour) return;
    const prev = hour;
    setHour(next);
    void save({ reminderHour: next }, () => setHour(prev));
  };

  const handleVisibilityChange = (value: ReminderVisibility) => {
    if (value === visibility) return;
    const prev = visibility;
    setVisibility(value);
    void save({ reminderVisibility: value }, () => setVisibility(prev));
  };

  const botLabel = `@${botAcct}`;
  const botLink = botUrl ? (
    <a href={botUrl} target="_blank" rel="noopener noreferrer" className="font-medium underline">
      {botLabel}
    </a>
  ) : (
    botLabel
  );

  return (
    // トグルと配下を1つの枠にまとめ、区切り線で「オンのときの設定」だと示す（DefaultsEditor と同じ形）
    <div className="rounded-lg border">
      <SettingToggleRow
        bare
        title="未投稿リマインダー"
        checked={hour !== null}
        onChange={() => updateHour(hour === null ? DEFAULT_REMINDER_HOUR : null)}
        disabled={isSaving}
      />

      {hour !== null && (
        <div className="space-y-5 border-t p-3">
          <div className="space-y-2">
            <Label>時間帯</Label>
            <SegmentControl
              value={String(hour)}
              options={HOUR_OPTIONS}
              onChange={(value) => updateHour(Number(value) as ReminderHour)}
              disabled={isSaving}
              size="xs"
              renderOption={(value) => `${value}時台`}
            />
          </div>

          <div className="space-y-2">
            <Label>公開範囲</Label>
            <SegmentControl
              value={visibility}
              options={[...REMINDER_VISIBILITIES]}
              onChange={handleVisibilityChange}
              disabled={isSaving}
              size="xs"
              renderOption={(value) => VISIBILITY_LABELS[value]}
            />
            {visibility === "direct" && (
              <div className="flex gap-1.5 rounded-md border border-amber-300 bg-amber-50 p-2 text-[11px] leading-relaxed text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden />
                <p>
                  {botLabel}{" "}
                  をフォローしていないと、ダイレクトのリマインダーは「保留中の通知」として扱われ、期待どおり届かないことがあります。先に{" "}
                  {botLink} をフォローするか、公開範囲を返信（非収載）に変更してください。
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
