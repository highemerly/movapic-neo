import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { ExpandableDetailImage } from "./ExpandableDetailImage";

// サーバー描画（document が無い環境）で落ちないことを確かめる。
// zoom=1 付きの URL を直接開くと initialOpen=true で SSR され、以前は
// createPortal(…, document.body) が ReferenceError を投げてページ全体が 500 になっていた。
const props = {
  imageId: "img-1",
  src: "https://example.com/a.webp",
  alt: "画像",
  aspectRatio: 1,
  maxVh: 70,
  prev: { href: "/u/a/status/img-0?zoom=1", imageUrl: "https://example.com/0.webp" },
  next: { href: "/u/a/status/img-2?zoom=1", imageUrl: "https://example.com/2.webp" },
};

describe("ExpandableDetailImage のサーバー描画", () => {
  it("document が無い環境である（前提の確認）", () => {
    expect(typeof document).toBe("undefined");
  });

  it("initialOpen=true でも落ちず、モーダルはハイドレーション後に開く（HTML には出さない）", () => {
    const html = renderToString(<ExpandableDetailImage {...props} initialOpen />);
    expect(html).toContain("タップで全画面表示");
    expect(html).not.toContain("画像の全画面表示");
  });
});
