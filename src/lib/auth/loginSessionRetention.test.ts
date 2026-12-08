import { describe, it, expect, vi, beforeEach } from "vitest";

// DB 境界をモックして、消す条件だけを検証する。
vi.mock("@/lib/db", () => ({
  default: {
    loginSession: {
      deleteMany: vi.fn(),
    },
  },
}));

import {
  LOGIN_SESSION_RETENTION_DAYS,
  loginSessionCutoff,
  purgeOldLoginSessions,
} from "./loginSessionRetention";
import prisma from "@/lib/db";

const mockDeleteMany = vi.mocked(prisma.loginSession.deleteMany);

const NOW = new Date("2026-12-06T12:00:00.000Z");

beforeEach(() => {
  vi.clearAllMocks();
});

describe("loginSessionCutoff", () => {
  it("保存期間はプライバシーポリシーと同じ92日", () => {
    expect(LOGIN_SESSION_RETENTION_DAYS).toBe(92);
  });

  it("92日前の時刻を返す", () => {
    expect(loginSessionCutoff(NOW).toISOString()).toBe("2026-09-05T12:00:00.000Z");
  });
});

describe("purgeOldLoginSessions", () => {
  it("92日より前に作られた履歴を、ユーザーで絞らずに消す", async () => {
    mockDeleteMany.mockResolvedValue({ count: 3 });

    const deleted = await purgeOldLoginSessions(NOW);

    expect(deleted).toBe(3);
    expect(mockDeleteMany).toHaveBeenCalledOnce();
    expect(mockDeleteMany.mock.calls[0][0]).toEqual({
      where: { createdAt: { lt: new Date("2026-09-05T12:00:00.000Z") } },
    });
  });

  it("失効済みかどうかは見ない（失効していない古い履歴も消す）", async () => {
    mockDeleteMany.mockResolvedValue({ count: 0 });

    await purgeOldLoginSessions(NOW);

    const where = mockDeleteMany.mock.calls[0][0]!.where as Record<string, unknown>;
    expect(Object.keys(where)).toEqual(["createdAt"]);
  });
});
