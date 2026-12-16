/**
 * シェア画像（コラージュ）の各マスで、写真のどこを正方形に切り抜くか（純粋・skia/sharp 非依存）。
 *
 * 一覧グリッドの ThumbnailImage（src/components/gallery/ThumbnailImage.tsx）と同じ見え方にする:
 * 正方形に合わせて短辺いっぱいに収め、文字のある角を基準に、文字の大きさごとの倍率で拡大する
 * （文字が小さい写真ほど強く拡大して、文字が読める大きさに揃える）。
 * ThumbnailImage は CSS（object-position・scale のクラス）で同じことをしているので、倍率・基準の角を
 * 変えるときは両方を直すこと。
 */

/** 文字の大きさごとの拡大率（ThumbnailImage の GRID_SCALE_CLASS と同じ値）。 */
const SCALE_BY_SIZE: Record<string, number> = {
  small: 1.4,
  medium: 1.25,
  large: 1.1,
  "extra-large": 1.0,
};

/** 文字の位置ごとの基準の角（ThumbnailImage の getPositionClasses と同じ）。 */
function anchorOf(position: string): { right: boolean; bottom: boolean; center: boolean } {
  switch (position) {
    case "top":
    case "left":
      return { right: false, bottom: false, center: false };
    case "bottom":
      return { right: false, bottom: true, center: false };
    case "right":
      return { right: true, bottom: false, center: false };
    default:
      return { right: false, bottom: false, center: true };
  }
}

export interface CropRect {
  left: number;
  top: number;
  /** 正方形の一辺（px）。 */
  side: number;
}

/** 幅 width・高さ height の写真から切り抜く正方形の範囲（整数 px・写真の内側に収まる）。 */
export function collageCropRect(
  width: number,
  height: number,
  position: string,
  size: string
): CropRect {
  const scale = SCALE_BY_SIZE[size] ?? SCALE_BY_SIZE.medium;
  const side = Math.max(1, Math.min(width, height, Math.round(Math.min(width, height) / scale)));
  const a = anchorOf(position);
  const left = a.center ? Math.round((width - side) / 2) : a.right ? width - side : 0;
  const top = a.center ? Math.round((height - side) / 2) : a.bottom ? height - side : 0;
  return { left, top, side };
}
