import { describe, it, expect, vi, beforeEach } from "vitest";

// 境界（認証・判定）を先頭でモックして外部を一切読ませない。
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/wrap/offer.server", () => ({ wrapOfferYear: vi.fn() }));

import { GET } from "./route";
import { getCurrentUser } from "@/lib/auth/session";
import { wrapOfferYear } from "@/lib/wrap/offer.server";

const mockAuth = vi.mocked(getCurrentUser);
const mockOfferYear = vi.mocked(wrapOfferYear);

type SessionUser = Awaited<ReturnType<typeof getCurrentUser>>;
const ME = { id: "me", username: "me", instance: { domain: "handon.club" } } as unknown as SessionUser;

beforeEach(() => {
  vi.clearAllMocks();
  mockAuth.mockResolvedValue(ME);
});

describe("GET /api/v1/wrap/offer", () => {
  it("未認証なら401", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
    expect(mockOfferYear).not.toHaveBeenCalled();
  });

  it("対象なら年を返す", async () => {
    mockOfferYear.mockResolvedValue(2026);
    const res = await GET();
    expect(await res.json()).toEqual({ year: 2026 });
    expect(mockOfferYear).toHaveBeenCalledWith("me");
  });

  it("対象でなければ null", async () => {
    mockOfferYear.mockResolvedValue(null);
    const res = await GET();
    expect(await res.json()).toEqual({ year: null });
  });
});
