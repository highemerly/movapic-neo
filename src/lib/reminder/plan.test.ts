import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  asPostDate,
  postDateOf,
  uniformSchedule,
  type BoundaryEntry,
  type BoundarySchedule,
} from "@/lib/dayClock";
import {
  botProfileUrl,
  buildReminderMessage,
  isValidReminderHour,
  isValidReminderVisibility,
  MAX_REMINDERS_PER_SLOT,
  planReminders,
  reminderKey,
  SEND_WINDOW_MS,
  slotHourOf,
  slotStartOf,
  spreadRunAt,
} from "./plan";

const d = (s: string) => asPostDate(s);
/** JST の壁時計の時刻 "YYYY-MM-DDTHH:mm" を Date にする。 */
const jst = (s: string) => new Date(`${s}:00+09:00`);
const entry = (fromDate: string, hour: number): BoundaryEntry => ({ fromDate: d(fromDate), hour });

// ローカル時刻のメソッドを使っていないことを、UTC でも JST でもない TZ で確かめる。
const originalTz = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "America/Los_Angeles";
});
afterAll(() => {
  process.env.TZ = originalTz;
});

describe("isValidReminderHour / isValidReminderVisibility", () => {
  it("19〜22 の数値だけを時間帯として受け付ける", () => {
    for (const h of [19, 20, 21, 22]) expect(isValidReminderHour(h)).toBe(true);
    for (const v of [18, 23, 0, "19", 19.5, null, undefined]) expect(isValidReminderHour(v)).toBe(false);
  });

  it("direct と unlisted だけを公開範囲として受け付ける", () => {
    expect(isValidReminderVisibility("direct")).toBe(true);
    expect(isValidReminderVisibility("unlisted")).toBe(true);
    for (const v of ["public", "private", "", null, 1]) expect(isValidReminderVisibility(v)).toBe(false);
  });
});

describe("slotHourOf / slotStartOf", () => {
  it("JST の 19〜22時台の :00/:15/:30/:45 はその時になる", () => {
    expect(slotHourOf(new Date("2026-12-13T10:00:00Z"))).toBe(19);
    expect(slotHourOf(new Date("2026-12-13T10:15:00Z"))).toBe(19);
    expect(slotHourOf(new Date("2026-12-13T10:45:00Z"))).toBe(19);
    expect(slotHourOf(new Date("2026-12-13T13:45:00Z"))).toBe(22);
  });

  it("時間帯の外は null", () => {
    expect(slotHourOf(jst("2026-12-13T18:45"))).toBeNull();
    expect(slotHourOf(jst("2026-12-13T23:00"))).toBeNull();
    expect(slotHourOf(jst("2026-12-14T00:15"))).toBeNull();
  });

  it("時間帯の頭は JST の h:00", () => {
    expect(slotStartOf(jst("2026-12-13T20:47"))).toEqual(jst("2026-12-13T20:00"));
  });
});

describe("planReminders", () => {
  const at19 = jst("2026-12-13T19:00");
  const zero: BoundarySchedule = [];
  const two = uniformSchedule(2);

  it("2時区切りの人が当日 1:30 に投稿した分は前日の記録なので、19時に送る相手に入る", () => {
    // 投稿の記録日は保存時に区切りで決まる（createdAt の JST 日付では 12/13 だが記録は 12/12）。
    const recorded = postDateOf(two, jst("2026-12-13T01:30"));
    expect(recorded).toBe("2026-12-12");

    const { targets } = planReminders({
      candidates: [{ userId: "u1", schedule: two }],
      now: at19,
      posted: new Set([reminderKey("u1", recorded)]),
      reminded: new Set(),
    });
    expect(targets).toEqual([{ userId: "u1", postDate: "2026-12-13" }]);
  });

  it("今日（記録日）に投稿があれば送らない（理由は posted）", () => {
    const { targets, excluded } = planReminders({
      candidates: [{ userId: "u1", schedule: zero }],
      now: at19,
      posted: new Set([reminderKey("u1", d("2026-12-13"))]),
      reminded: new Set(),
    });
    expect(targets).toEqual([]);
    expect(excluded).toEqual([{ userId: "u1", postDate: "2026-12-13", reason: "posted" }]);
  });

  it("今日の分を既に送っていれば（時間帯を変えても）2通目は送らない（理由は reminded）", () => {
    const { targets, excluded } = planReminders({
      candidates: [{ userId: "u1", schedule: zero }],
      now: jst("2026-12-13T22:00"),
      posted: new Set(),
      reminded: new Set([reminderKey("u1", d("2026-12-13"))]),
    });
    expect(targets).toEqual([]);
    expect(excluded).toEqual([{ userId: "u1", postDate: "2026-12-13", reason: "reminded" }]);
  });

  it("区切りが何時でも・変更を予約中でも、19〜22時台の今日は JST の暦日になる", () => {
    const schedules: BoundarySchedule[] = [
      [],
      uniformSchedule(4),
      // 今日は4時区切り、明日から0時区切り（予約中）
      [entry("2026-11-01", 4), entry("2026-12-14", 0)],
      // 今日は0時区切り、明日から4時区切り（予約中）
      [entry("2026-12-14", 4)],
    ];
    for (const now of [at19, jst("2026-12-13T22:59")]) {
      const { targets } = planReminders({
        candidates: schedules.map((schedule, i) => ({ userId: `u${i}`, schedule })),
        now,
        posted: new Set(),
        reminded: new Set(),
      });
      expect(targets.map((t) => t.postDate)).toEqual(schedules.map(() => "2026-12-13"));
    }
  });

  it("上限を超えた分は送らず overflow に数える", () => {
    const candidates = Array.from({ length: MAX_REMINDERS_PER_SLOT + 3 }, (_, i) => ({
      userId: `u${i}`,
      schedule: zero,
    }));
    const { targets, overflow } = planReminders({
      candidates,
      now: at19,
      posted: new Set(),
      reminded: new Set(),
    });
    expect(targets).toHaveLength(MAX_REMINDERS_PER_SLOT);
    expect(overflow).toBe(3);
  });
});

describe("spreadRunAt", () => {
  const within = (times: Date[], now: Date) => {
    const end = slotStartOf(now).getTime() + SEND_WINDOW_MS;
    for (const t of times) {
      expect(t.getTime()).toBeGreaterThanOrEqual(now.getTime());
      expect(t.getTime()).toBeLessThan(end);
    }
  };

  it("1通ならすぐ送る", () => {
    const now = jst("2026-12-13T19:00");
    expect(spreadRunAt(1, now)).toEqual([now]);
  });

  it("上限の通数でも、時間帯の頭+55分までに等間隔で並ぶ", () => {
    const now = jst("2026-12-13T19:00");
    const times = spreadRunAt(MAX_REMINDERS_PER_SLOT, now);
    within(times, now);
    expect(times[1].getTime() - times[0].getTime()).toBe(SEND_WINDOW_MS / MAX_REMINDERS_PER_SLOT);
  });

  it(":45 の回は残りの10分に詰める", () => {
    const now = jst("2026-12-13T21:45");
    within(spreadRunAt(10, now), now);
  });

  it("0通なら空", () => {
    expect(spreadRunAt(0, jst("2026-12-13T19:00"))).toEqual([]);
  });
});

describe("buildReminderMessage", () => {
  it("宛先のメンションと、Web から投稿する URL を入れる", () => {
    expect(buildReminderMessage("alice@handon.club", "https://pic.example/")).toBe(
      "@alice@handon.club まだ今日の写真がSHAMEZOに投稿されていません！ 画像と文字を返信して、連続投稿記録を続けましょう！\nまたは、Webから投稿: https://pic.example/create"
    );
  });

  it("アプリの URL が無い環境では Web 投稿の行を出さない", () => {
    expect(buildReminderMessage("alice@handon.club", "")).toBe(
      "@alice@handon.club まだ今日の写真がSHAMEZOに投稿されていません！ 画像と文字を返信して、連続投稿記録を続けましょう！"
    );
  });
});

describe("botProfileUrl", () => {
  it("Bot のサーバーと acct からプロフィールの URL を組む", () => {
    expect(botProfileUrl("https://handon.club/", "pic")).toBe("https://handon.club/@pic");
  });

  it("どちらかが未設定なら null", () => {
    expect(botProfileUrl("", "pic")).toBeNull();
    expect(botProfileUrl("https://handon.club", "")).toBeNull();
  });
});
