import { randomBytes } from "node:crypto";

/**
 * Wrap のページの URL（/wrap/<year>/<slug>）の乱数部分。
 * URL を知っている人だけが見られる、という前提をこの推測できなさで支えるので、128 bit を
 * 暗号論的乱数から取る（base64url で 22 文字）。
 */
export function generateWrapSlug(): string {
  return randomBytes(16).toString("base64url");
}

const SLUG_PATTERN = /^[A-Za-z0-9_-]{22}$/;

/** 形の合わない値は DB に問い合わせずに 404 にする。 */
export function isValidWrapSlug(s: unknown): s is string {
  return typeof s === "string" && SLUG_PATTERN.test(s);
}
