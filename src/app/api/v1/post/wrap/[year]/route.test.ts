import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// 境界（認証・トークン・Fediverse・DB を読むシェア先の解決）を先頭でモックする。
vi.mock("@/lib/auth/session", () => ({ getCurrentUserWithValidation: vi.fn() }));
vi.mock("@/lib/auth/tokens", () => ({ decryptToken: vi.fn(() => "token") }));
vi.mock("@/lib/fediverse/post", () => ({ postToMastodon: vi.fn(), postToMisskey: vi.fn() }));
vi.mock("@/lib/wrap/share.server", () => ({ resolveWrapShareTarget: vi.fn() }));

import { POST } from "./route";
import { getCurrentUserWithValidation } from "@/lib/auth/session";
import { postToMastodon, postToMisskey } from "@/lib/fediverse/post";
import { resolveWrapShareTarget } from "@/lib/wrap/share.server";
import { getWrapEdition } from "@/lib/wrap/config";

const mockAuth = vi.mocked(getCurrentUserWithValidation);
const mockMastodon = vi.mocked(postToMastodon);
const mockMisskey = vi.mocked(postToMisskey);
const mockTarget = vi.mocked(resolveWrapShareTarget);

type User = Awaited<ReturnType<typeof getCurrentUserWithValidation>>;
const mastodonUser = {
  id: "me",
  username: "me",
  accessToken: "enc",
  instance: { domain: "handon.club", type: "mastodon" },
} as unknown as User;
const misskeyUser = {
  ...mastodonUser,
  instance: { domain: "misskey.example", type: "misskey" },
} as unknown as User;

const TARGET = {
  edition: getWrapEdition(2026)!,
  caption: "2026年のSHAMEZOをふりかえりました",
  pageUrl: "https://pic.example/wrap/2026/AAAAAAAAAAAAAAAAAAAAAA",
  collageSummary: "2026年は95枚投稿しました",
};

function req(fields: Record<string, string | Blob>): [NextRequest, { params: Promise<{ year: string }> }] {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return [
    new NextRequest("http://localhost/api/v1/post/wrap/2026", { method: "POST", body: form }),
    { params: Promise.resolve({ year: "2026" }) },
  ];
}

const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" });

beforeEach(() => {
  vi.clearAllMocks();
  mockAuth.mockResolvedValue(mastodonUser);
  mockTarget.mockResolvedValue(TARGET);
  mockMastodon.mockResolvedValue({ success: true, postUrl: "https://handon.club/@me/1" });
  mockMisskey.mockResolvedValue({ success: true, postUrl: "https://misskey.example/notes/1" });
});

describe("POST /api/v1/post/wrap/[year]", () => {
  it("未認証なら401", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await POST(...req({ image: jpeg(), visibility: "public" }));
    expect(res.status).toBe(401);
  });

  it("公開範囲が不正なら400", async () => {
    const res = await POST(...req({ image: jpeg(), visibility: "direct" }));
    expect(res.status).toBe(400);
    expect(mockMastodon).not.toHaveBeenCalled();
  });

  it("JPEG 以外は400", async () => {
    const png = new Blob([new Uint8Array([0x89])], { type: "image/png" });
    const res = await POST(...req({ image: png, visibility: "public" }));
    expect(res.status).toBe(400);
  });

  it("本人のページが無ければ404で投稿しない", async () => {
    mockTarget.mockResolvedValue(null);
    const res = await POST(...req({ image: jpeg(), visibility: "public" }));
    expect(res.status).toBe(404);
    expect(mockMastodon).not.toHaveBeenCalled();
  });

  it("本文とページのリンクはサーバー側で決めて投稿する", async () => {
    const res = await POST(...req({ image: jpeg(), visibility: "followers", caption: "改ざん" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, postUrl: "https://handon.club/@me/1" });
    expect(mockMastodon).toHaveBeenCalledWith(
      expect.objectContaining({
        server: "handon.club",
        statusText: TARGET.caption,
        imageUrl: TARGET.pageUrl,
        mimeType: "image/jpeg",
        visibility: "private",
      })
    );
  });

  it("Misskey の非収載はホームで送る", async () => {
    mockAuth.mockResolvedValue(misskeyUser);
    const res = await POST(...req({ image: jpeg(), visibility: "unlisted" }));
    expect(res.status).toBe(200);
    expect(mockMisskey).toHaveBeenCalledWith(expect.objectContaining({ visibility: "home" }));
  });

  it("投稿先で失敗したら502を返し、再試行しない", async () => {
    mockMastodon.mockResolvedValue({ success: false, error: "boom", statusCode: 500 });
    const res = await POST(...req({ image: jpeg(), visibility: "public" }));
    expect(res.status).toBe(502);
    expect(mockMastodon).toHaveBeenCalledTimes(1);
  });
});
