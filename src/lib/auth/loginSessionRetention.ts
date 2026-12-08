/**
 * ログイン履歴（LoginSession）の保存期間。
 *
 * **プライバシーポリシーの約束を果たすための処理。** ポリシーは「IPアドレスや
 * User-Agent を含むセッション履歴は、保存期間を92日とし、経過した情報は速やかに
 * 消去する」と書いている。ここが消さないと、その一文が嘘になる。
 *
 * 定期ジョブ（src/lib/periodic/index.ts の `login-session-purge`、30分ごと）が
 * **全ユーザー分**を消す。以前はログインのたびに本人分だけを消していたため、
 * ログインしなくなった人の履歴（IP 入り）が何か月も残っていた（2026-12 時点で
 * 本番の4割が当時の保存期間の90日超・最古184日）。
 *
 * 消すと、その行の jti を持つ Cookie も認証を通らなくなる（getCurrentUser は
 * LoginSession の行が残っていることを確かめる）。スライディング更新はログインから
 * 92日で延長を止めるが、最後に延ばした7日窓は Cookie に残るので、行を消すことで
 * 「ログインから最長92日」（ポリシーの Cookie の表）がちょうど守られる。
 */
import prisma from "@/lib/db";

export const LOGIN_SESSION_RETENTION_DAYS = 92;

/** これより前に作られた履歴を消す */
export function loginSessionCutoff(now: Date): Date {
  return new Date(now.getTime() - LOGIN_SESSION_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

/** 保存期間を過ぎたログイン履歴を全ユーザー分消し、消した件数を返す */
export async function purgeOldLoginSessions(now = new Date()): Promise<number> {
  const { count } = await prisma.loginSession.deleteMany({
    where: { createdAt: { lt: loginSessionCutoff(now) } },
  });
  return count;
}
