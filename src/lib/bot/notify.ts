/**
 * Bot からの単発投稿（返信ではない）。
 *
 * - sendBotDirectMessage: 通報など運営者向けのお知らせを、管理者の acct 宛に direct で送る。
 * - sendBotMention: 利用者1人へのメンション（未投稿リマインダー）。結果を台帳に残すため成否を返す。
 */

import { USER_AGENT } from "@/lib/userAgent";

const REQUEST_TIMEOUT = 30000;

const getBotInstanceUrl = () => process.env.MASTODON_BOT_INSTANCE_URL || "";
const getBotAccessToken = () => process.env.MASTODON_BOT_ACCESS_TOKEN || "";

/**
 * 本文中の `@` の直後にゼロ幅スペースを挟み、Mastodon にメンションとして解釈させない。
 *
 * Mastodon は本文中の `@user` / `@user@host` をすべて宛先に加える。direct の本文に
 * 利用者の入力（通報理由など）が入ると、そこに書かれた任意の相手へ Bot から DM が届き、
 * 宛先に並ぶ管理者の acct もその相手に見えてしまう。
 */
export function neutralizeMentions(text: string): string {
  return text.replace(/@/g, "@\u200B");
}

/**
 * 管理者 acct（username@domain）の配列に対し、direct で同じメッセージを送る。
 * 宛先は toAccts だけ。message 中の `@` は無効化するので、本文に利用者の入力を
 * 含めても宛先は増えない。
 * Bot トークン未設定や送信失敗はログのみ（呼び出し側の処理は止めない）。
 */
export async function sendBotDirectMessage(
  toAccts: string[],
  message: string
): Promise<void> {
  const accessToken = getBotAccessToken();
  if (!accessToken) {
    console.warn("[bot-notify] MASTODON_BOT_ACCESS_TOKEN 未設定のため通知をスキップ");
    return;
  }
  if (!getBotInstanceUrl()) {
    console.warn("[bot-notify] MASTODON_BOT_INSTANCE_URL 未設定のため通知をスキップ");
    return;
  }
  if (toAccts.length === 0) {
    console.warn("[bot-notify] 宛先 acct が空のため通知をスキップ");
    return;
  }

  const instanceUrl = getBotInstanceUrl();
  // 宛先全員をメンションして1通の direct 投稿にまとめる
  const mentions = toAccts.map((acct) => `@${acct}`).join(" ");
  const statusText = `${mentions}\n${neutralizeMentions(message)}`;

  const response = await fetch(`${instanceUrl}/api/v1/statuses`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "User-Agent": USER_AGENT,
    },
    body: JSON.stringify({
      status: statusText,
      visibility: "direct",
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT),
  });

  if (!response.ok) {
    console.error(`[bot-notify] direct 投稿失敗: ${response.status}`);
  }
}

export type BotMentionResult =
  | { ok: true; statusId: string }
  | { ok: false; reason: string };

/**
 * 利用者1人へ、本文（宛先のメンションを含む）をそのまま Bot から投稿する。
 * 失敗しても例外は投げず、理由を返す（呼び出し側が台帳に残す）。再試行はしない
 * （Mastodon の投稿は冪等でなく、タイムアウト後に実は届いていた場合に二重になるため）。
 */
export async function sendBotMention(
  statusText: string,
  visibility: "direct" | "unlisted"
): Promise<BotMentionResult> {
  const accessToken = getBotAccessToken();
  const instanceUrl = getBotInstanceUrl();
  if (!accessToken || !instanceUrl) {
    return { ok: false, reason: "bot-not-configured" };
  }

  try {
    const response = await fetch(`${instanceUrl}/api/v1/statuses`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "User-Agent": USER_AGENT,
      },
      body: JSON.stringify({ status: statusText, visibility }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    });
    if (!response.ok) {
      return { ok: false, reason: `http-${response.status}` };
    }
    const status = (await response.json()) as { id?: unknown };
    return { ok: true, statusId: String(status.id ?? "") };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.name : "unknown" };
  }
}
