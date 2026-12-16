import { describe, it, expect } from "vitest";
import {
  toWrapCreatedNotificationData,
  wrapCreatedNotificationHref,
  wrapCreatedNotificationId,
  wrapCreatedNotificationIdPrefix,
  wrapCreatedNotificationLines,
} from "./wrapCreatedNotificationType";

const SLUG = "AAAAAAAAAAAAAAAAAAAAAA";

describe("wrapCreatedNotificationId", () => {
  it("ユーザー×年の前置きに slug を付ける（作り直すと別の通知になる）", () => {
    expect(wrapCreatedNotificationId("u1", 2026, SLUG)).toBe(`wrap-created-u1-2026-${SLUG}`);
    expect(wrapCreatedNotificationId("u1", 2026, SLUG).startsWith(wrapCreatedNotificationIdPrefix("u1", 2026))).toBe(
      true
    );
  });
});

describe("toWrapCreatedNotificationData", () => {
  it("年と slug を取り出す", () => {
    expect(toWrapCreatedNotificationData({ year: 2026, slug: SLUG })).toEqual({ year: 2026, slug: SLUG });
  });

  it("形が違えば null", () => {
    expect(toWrapCreatedNotificationData(null)).toBeNull();
    expect(toWrapCreatedNotificationData({ year: 2026 })).toBeNull();
    expect(toWrapCreatedNotificationData({ year: "2026", slug: SLUG })).toBeNull();
  });
});

describe("wrapCreatedNotificationLines", () => {
  it("ベルは短い体言止め", () => {
    expect(wrapCreatedNotificationLines({ year: 2026, slug: SLUG }, "bell")).toEqual({
      title: "✨2026年のふりかえり",
      detail: "ページを作りました",
    });
  });

  it("通知一覧は文章で終える", () => {
    expect(wrapCreatedNotificationLines({ year: 2026, slug: SLUG }, "page").detail).toBe(
      "2026年のふりかえりのページを作りました。"
    );
  });
});

describe("wrapCreatedNotificationHref", () => {
  it("作ったページ（パーマリンク）へ", () => {
    expect(wrapCreatedNotificationHref({ year: 2026, slug: SLUG })).toBe(`/wrap/2026/${SLUG}`);
  });

  it("読めない行は通知一覧へ", () => {
    expect(wrapCreatedNotificationHref(null)).toBe("/notifications");
  });
});
