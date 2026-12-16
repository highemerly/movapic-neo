import { describe, it, expect } from "vitest";
import { getWrapEdition, invitingWrapEdition, isWrapOpen, wrapMonths, wrapPeriodLabel } from "./config";
import { generateWrapSlug, isValidWrapSlug } from "./slug";

describe("getWrapEdition", () => {
  it("数値でも URL の文字列でも引ける", () => {
    expect(getWrapEdition(2026)?.year).toBe(2026);
    expect(getWrapEdition("2026")?.year).toBe(2026);
  });

  it("無い年・数字でない値は null", () => {
    expect(getWrapEdition(2025)).toBeNull();
    expect(getWrapEdition("2026abc")).toBeNull();
    expect(getWrapEdition("")).toBeNull();
  });
});

describe("invitingWrapEdition", () => {
  it("締め日の翌日 4:00 JST（全員の締め日が終わった時刻）から出す", () => {
    expect(invitingWrapEdition(new Date("2026-12-16T03:59:59+09:00"))).toBeNull();
    expect(invitingWrapEdition(new Date("2026-12-16T04:00:00+09:00"))?.year).toBe(2026);
  });

  it("期限の前は案内を出し、期限を過ぎたら出さない", () => {
    expect(invitingWrapEdition(new Date("2026-12-20T00:00:00+09:00"))?.year).toBe(2026);
    expect(invitingWrapEdition(new Date("2027-01-10T23:59:59+09:00"))?.year).toBe(2026);
    expect(invitingWrapEdition(new Date("2027-01-11T00:00:00+09:00"))).toBeNull();
  });
});

describe("isWrapOpen", () => {
  it("作成は 1/10 いっぱいまで受け付ける", () => {
    const e = getWrapEdition(2026)!;
    expect(isWrapOpen(e, new Date("2027-01-10T23:59:59+09:00"))).toBe(true);
    expect(isWrapOpen(e, new Date("2027-01-11T00:00:00+09:00"))).toBe(false);
  });
});

describe("wrapMonths", () => {
  it("2026 年は3月から12月まで", () => {
    expect(wrapMonths(getWrapEdition(2026)!)).toEqual([
      "2026-03",
      "2026-04",
      "2026-05",
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
  });
});

describe("wrapPeriodLabel", () => {
  it("最初の月から締め日までを表示する", () => {
    expect(wrapPeriodLabel(getWrapEdition(2026)!)).toBe("2026年3月〜12月15日");
  });
});

describe("slug", () => {
  it("生成した値は形の検査を通り、毎回違う", () => {
    const a = generateWrapSlug();
    const b = generateWrapSlug();
    expect(isValidWrapSlug(a)).toBe(true);
    expect(a).not.toBe(b);
  });

  it("形の合わない値は通さない", () => {
    expect(isValidWrapSlug("short")).toBe(false);
    expect(isValidWrapSlug("a".repeat(21) + "/")).toBe(false);
    expect(isValidWrapSlug(undefined)).toBe(false);
  });
});
