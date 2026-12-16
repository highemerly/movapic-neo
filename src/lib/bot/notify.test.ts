import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from "vitest";
import { neutralizeMentions, sendBotDirectMessage } from "./notify";

// Mastodon が本文からメンションを拾う正規表現（Account::MENTION_RE）の要点:
// 直前が単語文字・`/`・`=` でない `@` の直後にユーザー名が続くもの。
const MASTODON_MENTION_RE = /(?<![=/\p{L}\p{N}_])@([a-z0-9_]+(?:[a-z0-9_.-]+[a-z0-9_]+)?)(?:@[\p{L}\p{N}_]+(?:[.-]+[\p{L}\p{N}_]+)*)?/giu;

let mockFetch: Mock;

beforeEach(() => {
  mockFetch = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", mockFetch);
  vi.stubEnv("MASTODON_BOT_ACCESS_TOKEN", "token");
  vi.stubEnv("MASTODON_BOT_INSTANCE_URL", "https://bot.example");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const sentStatus = (): string => JSON.parse(mockFetch.mock.calls[0][1].body).status;

describe("neutralizeMentions", () => {
  it("@user@host も @user もメンションとして拾われなくなる", () => {
    const text = "@victim@example.social と @local を見て";
    expect(text.match(MASTODON_MENTION_RE)).toHaveLength(2);
    expect(neutralizeMentions(text).match(MASTODON_MENTION_RE)).toBeNull();
  });

  it("@ を含まない文はそのまま", () => {
    expect(neutralizeMentions("不適切な画像です")).toBe("不適切な画像です");
  });
});

describe("sendBotDirectMessage", () => {
  it("宛先は toAccts だけで、本文中のメンションは宛先に加わらない", async () => {
    await sendBotDirectMessage(
      ["admin@handon.club"],
      "🚩 新しい通報があります\n理由: @victim@example.social 詐欺です"
    );
    const status = sentStatus();
    const mentioned = [...status.matchAll(MASTODON_MENTION_RE)].map((m) => m[0]);
    expect(mentioned).toEqual(["@admin@handon.club"]);
    expect(status).toContain("詐欺です");
  });

  it("direct で送る", async () => {
    await sendBotDirectMessage(["admin@handon.club"], "hello");
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).visibility).toBe("direct");
  });
});
