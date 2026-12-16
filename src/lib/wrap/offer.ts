/**
 * ログイン直後に出す「ふりかえりを作りませんか？」モーダルの受け渡し。
 *
 * ログインのコールバック（サーバー）が対象かを判定し、短命の Cookie に年を入れてリダイレクトする。
 * 着地先は人によって違う（自分のページ・returnTo・初回は /create）ので、全ページ共通の
 * WrapOfferModal（root layout）が Cookie を読んでモーダルを出し、すぐに消す（リロードで出し直さない）。
 * クライアントが読むので httpOnly にしない（中身は年だけ）。
 *
 * クライアントからも import されるため、サーバー専用 API・env を import しないこと。
 */

export const WRAP_OFFER_COOKIE = "wrap_offer";

/** 着地してからモーダルを出すまでの猶予。リダイレクト直後に読まれなければ、後から出さない。 */
export const WRAP_OFFER_COOKIE_MAX_AGE_SECONDS = 600;

/** Cookie の値（年）を読む。形が違えば null。 */
export function parseWrapOfferCookie(value: string | null | undefined): number | null {
  return value && /^\d{4}$/.test(value) ? Number(value) : null;
}
