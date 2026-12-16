import { describe, it, expect } from "vitest";
import { parseWrapOfferCookie } from "./offer";

describe("parseWrapOfferCookie", () => {
  it("4桁の年を読む", () => {
    expect(parseWrapOfferCookie("2026")).toBe(2026);
  });

  it("形が違えば null", () => {
    expect(parseWrapOfferCookie(null)).toBeNull();
    expect(parseWrapOfferCookie("")).toBeNull();
    expect(parseWrapOfferCookie("2026x")).toBeNull();
  });
});
