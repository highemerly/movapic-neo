import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// 境界（認証・DB・投稿の有無）を先頭でモックして外部を一切読ませない。
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/db", () => ({
  default: {
    wrap: { findUnique: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
    notification: { create: vi.fn(), deleteMany: vi.fn() },
    // 配列形式のトランザクション: 渡された操作をそのまま待つ（どれかが失敗すれば全体が失敗する）。
    $transaction: vi.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
  },
}));
vi.mock("@/lib/wrap/load.server", () => ({ hasWrapPosts: vi.fn() }));

import { POST, DELETE } from "./route";
import { getCurrentUser } from "@/lib/auth/session";
import prisma from "@/lib/db";
import { hasWrapPosts } from "@/lib/wrap/load.server";
import { isValidWrapSlug } from "@/lib/wrap/slug";

const mockAuth = vi.mocked(getCurrentUser);
const mockFindUnique = vi.mocked(prisma.wrap.findUnique);
const mockCreate = vi.mocked(prisma.wrap.create);
const mockDeleteMany = vi.mocked(prisma.wrap.deleteMany);
const mockNotificationCreate = vi.mocked(prisma.notification.create);
const mockNotificationDeleteMany = vi.mocked(prisma.notification.deleteMany);
const mockHasPosts = vi.mocked(hasWrapPosts);

type SessionUser = Awaited<ReturnType<typeof getCurrentUser>>;
const ME = { id: "me", username: "me", instance: { domain: "handon.club" } } as unknown as SessionUser;
const SLUG = "AAAAAAAAAAAAAAAAAAAAAA";

function req(method: string, year = "2026"): [NextRequest, { params: Promise<{ year: string }> }] {
  return [
    new NextRequest(`http://localhost/api/v1/wrap/${year}`, { method }),
    { params: Promise.resolve({ year }) },
  ];
}

beforeEach(() => {
  vi.clearAllMocks();
  mockAuth.mockResolvedValue(ME);
  mockHasPosts.mockResolvedValue(true);
});

describe("POST /api/v1/wrap/[year]", () => {
  it("未認証なら401", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await POST(...req("POST"));
    expect(res.status).toBe(401);
  });

  it("ふりかえりの無い年なら404", async () => {
    const res = await POST(...req("POST", "2025"));
    expect(res.status).toBe(404);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("作成済みなら作り直さずに同じページを返す", async () => {
    mockFindUnique.mockResolvedValue({ slug: SLUG } as never);
    const res = await POST(...req("POST"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ slug: SLUG, path: `/wrap/2026/${SLUG}` });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("受付の期限を過ぎたら新しくは作らない（403）", async () => {
    vi.useFakeTimers({ now: new Date("2027-01-11T00:00:00+09:00"), toFake: ["Date"] });
    try {
      mockFindUnique.mockResolvedValue(null);
      const res = await POST(...req("POST"));
      expect(res.status).toBe(403);
      expect(mockCreate).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("受付の期限を過ぎても、作成済みのページは返す", async () => {
    vi.useFakeTimers({ now: new Date("2027-01-11T00:00:00+09:00"), toFake: ["Date"] });
    try {
      mockFindUnique.mockResolvedValue({ slug: SLUG } as never);
      const res = await POST(...req("POST"));
      expect(res.status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it("期間内の公開投稿が無ければ400で作らない", async () => {
    mockFindUnique.mockResolvedValue(null);
    mockHasPosts.mockResolvedValue(false);
    const res = await POST(...req("POST"));
    expect(res.status).toBe(400);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("未作成なら乱数の slug で作り、そのパスを返す", async () => {
    mockFindUnique.mockResolvedValue(null);
    mockCreate.mockImplementation((async (args: { data: { slug: string } }) => ({
      slug: args.data.slug,
    })) as never);
    const res = await POST(...req("POST"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(isValidWrapSlug(body.slug)).toBe(true);
    expect(body.path).toBe(`/wrap/2026/${body.slug}`);
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ userId: "me", year: 2026 }) })
    );
  });

  it("作ったら本人に、そのページへのリンクの通知を1通作る", async () => {
    mockFindUnique.mockResolvedValue(null);
    mockCreate.mockResolvedValue({} as never);
    mockNotificationCreate.mockResolvedValue({} as never);
    const res = await POST(...req("POST"));
    const { slug } = await res.json();
    expect(mockNotificationCreate).toHaveBeenCalledWith({
      data: {
        id: `wrap-created-me-2026-${slug}`,
        userId: "me",
        type: "wrap-created",
        data: { year: 2026, slug },
      },
    });
  });

  it("作成済みのページを返すときは、通知を作り直さない", async () => {
    mockFindUnique.mockResolvedValue({ slug: SLUG } as never);
    await POST(...req("POST"));
    expect(mockNotificationCreate).not.toHaveBeenCalled();
  });

  it("同時に作られて一意制約に当たったら、先にできたページを返す", async () => {
    mockFindUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ slug: SLUG } as never);
    mockCreate.mockRejectedValue({ code: "P2002" });
    const res = await POST(...req("POST"));
    expect(res.status).toBe(200);
    expect((await res.json()).slug).toBe(SLUG);
  });
});

describe("DELETE /api/v1/wrap/[year]", () => {
  it("未認証なら401", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await DELETE(...req("DELETE"));
    expect(res.status).toBe(401);
    expect(mockDeleteMany).not.toHaveBeenCalled();
  });

  it("自分のその年のページだけを消す", async () => {
    mockDeleteMany.mockResolvedValue({ count: 1 });
    const res = await DELETE(...req("DELETE"));
    expect(res.status).toBe(200);
    expect(mockDeleteMany).toHaveBeenCalledWith({ where: { userId: "me", year: 2026 } });
  });

  it("そのページの「作りました」通知も消す（リンク切れを残さない）", async () => {
    mockDeleteMany.mockResolvedValue({ count: 1 });
    mockNotificationDeleteMany.mockResolvedValue({ count: 1 });
    await DELETE(...req("DELETE"));
    expect(mockNotificationDeleteMany).toHaveBeenCalledWith({
      where: { userId: "me", type: "wrap-created", id: { startsWith: "wrap-created-me-2026-" } },
    });
  });
});
