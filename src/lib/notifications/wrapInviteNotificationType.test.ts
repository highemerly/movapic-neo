import { describe, it, expect } from "vitest";
import {
  toWrapInviteNotificationData,
  wrapInviteNotificationHref,
  wrapInviteNotificationId,
  wrapInviteNotificationLines,
} from "./wrapInviteNotificationType";

describe("wrapInviteNotificationId", () => {
  it("ユーザー×年で決まる", () => {
    expect(wrapInviteNotificationId("u1", 2026)).toBe("wrap-invite-u1-2026");
  });
});

describe("toWrapInviteNotificationData", () => {
  it("年が整数なら取り出す", () => {
    expect(toWrapInviteNotificationData({ year: 2026 })).toEqual({ year: 2026 });
  });

  it("形が違えば null", () => {
    expect(toWrapInviteNotificationData(null)).toBeNull();
    expect(toWrapInviteNotificationData({ year: "2026" })).toBeNull();
    expect(toWrapInviteNotificationData({})).toBeNull();
  });
});

describe("wrapInviteNotificationLines", () => {
  it("ベルは短い体言止め", () => {
    expect(wrapInviteNotificationLines({ year: 2026 }, "bell")).toEqual({
      title: "✨2026年のふりかえり",
      detail: "ふりかえりを作れます",
    });
  });

  it("通知一覧は文章で終える", () => {
    expect(wrapInviteNotificationLines({ year: 2026 }, "page").detail).toBe(
      "2026年の記録を1ページにまとめて、シェアできます。"
    );
  });

  it("年が読めない行は年を出さない", () => {
    expect(wrapInviteNotificationLines(null, "bell").title).toBe("✨ふりかえり");
  });
});

describe("wrapInviteNotificationHref", () => {
  it("その年の入口へ（作成済みなら入口が本人のページへ転送する）", () => {
    expect(wrapInviteNotificationHref({ year: 2026 })).toBe("/wrap/2026");
  });

  it("年が読めない行は通知一覧へ", () => {
    expect(wrapInviteNotificationHref(null)).toBe("/notifications");
  });
});
