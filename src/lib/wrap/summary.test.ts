import { describe, it, expect } from "vitest";
import { asPostDate, type PostDate } from "@/lib/dayClock";
import { getWrapEdition } from "./config";
import {
  buildCollageSummary,
  buildHeatmap,
  wrapStartedOn,
  buildWrapCaption,
  countPerfectMonths,
  heatLevel,
  longestStreak,
  pickBest,
  summarizeAchievements,
  summarizeStats,
  summarizeStyle,
  topChoice,
} from "./summary";

const edition = getWrapEdition(2026)!;
const d = (s: string): PostDate => asPostDate(s);

describe("longestStreak", () => {
  it("投稿が無ければ 0", () => {
    expect(longestStreak([])).toBe(0);
  });

  it("同じ日の複数投稿は1日として数え、いちばん長い連続を返す", () => {
    const dates = [
      d("2026-03-01"),
      d("2026-03-02"),
      d("2026-03-02"),
      d("2026-03-03"),
      d("2026-03-10"),
      d("2026-03-11"),
    ];
    expect(longestStreak(dates)).toBe(3);
  });

  it("月をまたいでも続いていれば数える", () => {
    expect(longestStreak([d("2026-03-31"), d("2026-04-01"), d("2026-04-02")])).toBe(3);
  });

  it("並び順に依存しない", () => {
    expect(longestStreak([d("2026-05-03"), d("2026-05-01"), d("2026-05-02")])).toBe(3);
  });
});

describe("countPerfectMonths", () => {
  it("期間に丸ごと入る月の皆勤賞だけを数える（締め日を含む12月は数えない）", () => {
    const keys = [
      "perfect-month:2026-03",
      "perfect-month:2026-11",
      "perfect-month:2026-12",
      "perfect-month:2027-01",
      "posts:50",
    ];
    expect(countPerfectMonths(keys, edition)).toBe(2);
  });
});

describe("summarizeStats", () => {
  it("投稿数・投稿日数・最長連続・皆勤賞の数・獲得したリアクションの合計をまとめる", () => {
    const images = [
      { postDate: d("2026-04-01"), favoriteCount: 3 },
      { postDate: d("2026-04-01"), favoriteCount: 0 },
      { postDate: d("2026-04-02"), favoriteCount: 10 },
      { postDate: d("2026-04-05"), favoriteCount: 1 },
    ];
    expect(summarizeStats(images, ["perfect-month:2026-04"], edition)).toEqual({
      postCount: 4,
      postedDays: 3,
      longestStreak: 2,
      perfectMonths: 1,
      reactionCount: 14,
    });
  });
});

describe("buildHeatmap", () => {
  const months = buildHeatmap(
    [{ postDate: d("2026-03-01") }, { postDate: d("2026-03-01") }, { postDate: d("2026-12-15") }],
    edition,
    null
  );

  it("サービス開始の3月から締め日の12月まで1行ずつ並べる", () => {
    expect(months.map((m) => m.month)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("各行はその月の日数ぶんのセルを持つ", () => {
    expect(months[0].days).toHaveLength(31);
    expect(months[1].days).toHaveLength(30);
  });

  it("日ごとの投稿数を数える", () => {
    expect(months[0].days[0]).toEqual({ day: 1, count: 2, outside: false });
    expect(months[0].days[1].count).toBe(0);
  });

  it("締め日の後の日は集計の外にする（締め日は含む）", () => {
    const dec = months[9].days;
    expect(dec[14]).toEqual({ day: 15, count: 1, outside: false });
    expect(dec[15].outside).toBe(true);
    expect(dec[30].outside).toBe(true);
  });

  it("始めた日より前の日は集計の外にする（始めた日は含む）", () => {
    const june = buildHeatmap([], edition, d("2026-06-10"));
    expect(june[0].days.every((x) => x.outside)).toBe(true); // 3月
    expect(june[3].days[8].outside).toBe(true); // 6/9
    expect(june[3].days[9].outside).toBe(false); // 6/10
  });
});

describe("wrapStartedOn", () => {
  it("登録日と期間内の最初の投稿の早いほう", () => {
    expect(wrapStartedOn(d("2026-06-10"), [{ postDate: d("2026-07-01") }])).toBe("2026-06-10");
    expect(wrapStartedOn(d("2026-06-10"), [{ postDate: d("2026-04-01") }])).toBe("2026-04-01");
    expect(wrapStartedOn(d("2026-06-10"), [])).toBe("2026-06-10");
  });
});

describe("heatLevel", () => {
  it("0枚・1枚・2枚・3枚以上で4段階", () => {
    expect([0, 1, 2, 3, 9].map(heatLevel)).toEqual([0, 1, 2, 3, 3]);
  });
});

describe("pickBest", () => {
  const img = (id: string, favoriteCount: number, iso: string) => ({
    id,
    favoriteCount,
    createdAt: new Date(iso),
  });

  it("リアクションの多い順に n 枚", () => {
    const best = pickBest(
      [
        img("a", 1, "2026-03-01T00:00:00Z"),
        img("b", 5, "2026-03-02T00:00:00Z"),
        img("c", 3, "2026-03-03T00:00:00Z"),
        img("d", 0, "2026-03-04T00:00:00Z"),
        img("e", 4, "2026-03-05T00:00:00Z"),
      ],
      4
    );
    expect(best.map((i) => i.id)).toEqual(["b", "e", "c", "a"]);
  });

  it("同数は先に投稿したほうを上にする", () => {
    const best = pickBest(
      [img("late", 2, "2026-05-01T00:00:00Z"), img("early", 2, "2026-04-01T00:00:00Z")],
      4
    );
    expect(best.map((i) => i.id)).toEqual(["early", "late"]);
  });

  it("n 枚に満たなければあるだけ返す", () => {
    expect(pickBest([img("a", 0, "2026-03-01T00:00:00Z")], 4)).toHaveLength(1);
  });
});

describe("topChoice", () => {
  it("いちばん多い値と割合を返す", () => {
    expect(topChoice(["a", "b", "a", "a"])).toEqual({ value: "a", share: 0.75 });
  });

  it("空なら null", () => {
    expect(topChoice([])).toBeNull();
  });
});

describe("summarizeStyle", () => {
  const base = { font: "hui-font", color: "white", position: "bottom", arrangement: "none", season: null };

  it("シーズン投稿は数えない", () => {
    const style = summarizeStyle([
      base,
      { ...base, font: "noto-sans-jp" },
      { ...base, font: "noto-sans-jp" },
      { ...base, font: "horror-mincho", season: "kimodameshi-2026" },
      { ...base, font: "horror-mincho", season: "kimodameshi-2026" },
      { ...base, font: "horror-mincho", season: "kimodameshi-2026" },
    ]);
    expect(style?.font).toEqual({ value: "noto-sans-jp", share: 2 / 3 });
    expect(style?.color).toEqual({ value: "white", share: 1 });
  });

  it("シーズン投稿しか無ければ null", () => {
    expect(summarizeStyle([{ ...base, season: "christmas-2026" }])).toBeNull();
  });
});

describe("summarizeAchievements", () => {
  it("金銀の数と、持っている人の割合が低い順に2つを返す", () => {
    const items = [
      { key: "first-post", category: "first-post" },
      { key: "perfect-month:2026-05", category: "perfect-month" },
      { key: "early-adopter", category: "early-adopter" },
    ];
    const holders = new Map([
      ["first-post", 100],
      ["perfect-month:2026-05", 5],
      ["early-adopter", 40],
    ]);
    const r = summarizeAchievements(items, holders, 100);
    expect(r.total).toBe(r.gold + r.silver);
    expect(r.total).toBe(3);
    expect(r.rarest.map((a) => a.key)).toEqual(["perfect-month:2026-05", "early-adopter"]);
    expect(r.rarest[0].rate).toBe(0.05);
    expect(r.rarest[0].title).toBe("皆勤賞（2026年5月）");
  });

  it("月間投稿日数は珍しさの候補にしない", () => {
    const items = [
      { key: "first-post", category: "first-post" },
      { key: "month-days:2026-05:10", category: "month-days" },
    ];
    const holders = new Map([
      ["first-post", 50],
      ["month-days:2026-05:10", 1],
    ]);
    expect(summarizeAchievements(items, holders, 100).rarest.map((a) => a.key)).toEqual(["first-post"]);
  });

  it("同率は金を上にする", () => {
    const items = [
      { key: "first-post", category: "first-post" },
      { key: "early-adopter", category: "early-adopter" },
    ];
    const holders = new Map([
      ["first-post", 10],
      ["early-adopter", 10],
    ]);
    expect(summarizeAchievements(items, holders, 100).rarest[0].key).toBe("early-adopter");
  });

  it("実績が無ければ rarest は空", () => {
    expect(summarizeAchievements([], new Map(), 100)).toEqual({
      total: 0,
      gold: 0,
      silver: 0,
      rarest: [],
    });
  });
});

describe("buildCollageSummary", () => {
  it("その年の投稿枚数を一文にする（3桁区切り）", () => {
    expect(buildCollageSummary(2026, { postCount: 95 })).toBe("2026年は95枚投稿しました");
    expect(buildCollageSummary(2026, { postCount: 1234 })).toBe("2026年は1,234枚投稿しました");
  });
});

describe("buildWrapCaption", () => {
  const stats = { postCount: 120, postedDays: 90, longestStreak: 30, perfectMonths: 0, reactionCount: 0 };

  it("投稿・日数・最長連続とハッシュタグを載せる", () => {
    expect(buildWrapCaption(2026, stats)).toBe(
      [
        "2026年のSHAMEZOをふりかえりました",
        "📷 120枚・🗓️ 90日投稿",
        "🔥 最長30日連続",
        "#SHAMEZO2026",
      ].join("\n")
    );
  });

  it("皆勤賞があれば回数を足す", () => {
    expect(buildWrapCaption(2026, { ...stats, perfectMonths: 2 })).toContain(
      "🔥 最長30日連続・👑 皆勤賞2回"
    );
  });
});
