import { describe, it, expect } from "vitest";
import { collageCropRect } from "./collageCrop";

describe("collageCropRect", () => {
  it("文字が上なら左上の角を基準に切り抜く（中サイズは 1.25 倍に拡大＝短辺の 1/1.25）", () => {
    expect(collageCropRect(2000, 1500, "top", "medium")).toEqual({ left: 0, top: 0, side: 1200 });
  });

  it("文字が左でも左上を基準にする", () => {
    expect(collageCropRect(1500, 2000, "left", "medium")).toEqual({ left: 0, top: 0, side: 1200 });
  });

  it("文字が下なら左下を基準にする", () => {
    expect(collageCropRect(2000, 1500, "bottom", "medium")).toEqual({ left: 0, top: 300, side: 1200 });
  });

  it("文字が右なら右上を基準にする", () => {
    expect(collageCropRect(2000, 1500, "right", "medium")).toEqual({ left: 800, top: 0, side: 1200 });
  });

  it("文字が小さいほど強く拡大する（特大は拡大しない）", () => {
    expect(collageCropRect(1000, 1000, "top", "small").side).toBe(714);
    expect(collageCropRect(1000, 1000, "top", "large").side).toBe(909);
    expect(collageCropRect(1000, 1000, "top", "extra-large").side).toBe(1000);
  });

  it("知らない位置は中央、知らない大きさは中サイズとして扱う", () => {
    expect(collageCropRect(1000, 1000, "unknown", "unknown")).toEqual({ left: 100, top: 100, side: 800 });
  });
});
