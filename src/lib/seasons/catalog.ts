/**
 * シーズン（期間限定）レジストリ。
 *
 * シーズンは position/color/size/font/arrangement とは独立した特殊モードで、選択すると
 * それら通常オプションを完全に上書きし、プリセットの装飾で生成する（縦書き短冊など）。
 * 文字の向きはプリセットの position で決まる（left/right=縦書き・top/bottom=横書き）。
 *
 * このファイルは「純粋な静的config」。worker-front（期間検証・ラベル表示）と
 * compute（実際の描画）の両方から import される。React / DB / 秘密情報に依存しないこと。
 *
 * 重要な不変条件:
 * - `key` は永続。実績キー `season:<key>` の一部になるためリネーム・使い回し禁止。
 * - 期間チェックは生成・投稿のみ（worker-front 側）。閲覧・削除は常に可能。
 *   期間が過ぎれば二度と生成できない＝「同じオプションは二度と使えない」を期間で担保。
 */

import type { Position, Color, Size, FontFamily } from "@/types";

/** compute のレンダラ分岐キー（装飾の種類） */
export type SeasonDecoration =
  | "tanzaku"
  | "obake"
  | "hagaki"
  | "tsukimi"
  | "lantern"
  | "momiji"
  | "christmas"
  | "shimenawa";

export interface SeasonDef {
  /** 永続キー。例: "tanabata-2026"（実績キーになるためリネーム禁止） */
  key: string;
  /** 表示名（実績名・UI・詳細ページに出る）。例: "七夕" */
  label: string;
  /** 開始日時（JST ISO・この瞬間以降が有効） */
  start: string;
  /** 終了日時（JST ISO・この瞬間以前が有効） */
  end: string;
  /**
   * 通常パイプライン互換のためのプリセット。compute がこの値で描画し、DBのスタイル列にも
   * この実値を保存する（タイル表示のフォーカス位置・拡大率を実描画に一致させるため）。
   * 実績は別途 season:null フィルタで隔離するので、列に実値が入っても既存実績は汚染されない。
   *
   * textColorHex / strokeColorHex は「描画専用」の上書き色（hex/rgba）。Color enum に無い色
   * （例: 黒）を使いたいシーズン用。未指定なら color から通常どおり決定する。
   * strokeColorHex を透明にすると縁取りなし＝マジックで書いたような見た目になる。
   */
  preset: {
    position: Position;
    color: Color;
    size: Size;
    font: FontFamily;
    textColorHex?: string;
    strokeColorHex?: string;
    /**
     * 文字色の繰り返し（描画専用・横書きのみ）。指定すると1文字ずつこの順に色を替える
     * （空白は数えない）。textColorHex より優先。例: クリスマスの赤・緑の交互。
     */
    textColorCycle?: string[];
  };
  /** 装飾の種類（compute の seasons レンダラが分岐に使う） */
  decoration: SeasonDecoration;
  /** UI/詳細ページ向けの一言説明 */
  description: string;
}

/**
 * シーズン定義一覧。新シーズン追加はここに1要素足すだけ（デプロイが必要）。
 * 同時にアクティブになるシーズンは1つを前提（期間を重ねない）。
 */
export const SEASONS: SeasonDef[] = [
  {
    key: "tanabata-2026",
    label: "七夕",
    start: "2026-07-01T00:00:00+09:00",
    end: "2026-07-12T23:59:59+09:00",
    preset: {
      position: "right", // 縦書き（右）
      color: "white", // DB列用（描画はマジック風の黒文字＝下の textColorHex で上書き）
      size: "medium",
      font: "hui-font", // ふい字
      textColorHex: "#1a1a1a", // 短冊にマジックで書いた黒文字
      strokeColorHex: "rgba(0,0,0,0)", // 縁取りなし
    },
    decoration: "tanzaku", // 短冊風の背景
    description: "縦書き・短冊風の七夕限定デコレーション",
  },
  {
    key: "kimodameshi-2026",
    label: "肝試し",
    start: "2026-07-19T00:00:00+09:00",
    end: "2026-08-01T23:59:59+09:00",
    preset: {
      position: "right", // 縦書き（右）
      color: "white", // DB列用（描画は骨白＝下の textColorHex で上書き）
      size: "medium",
      font: "horror-mincho", // 肝試し限定の怖い明朝（通常は選択不可）
      textColorHex: "#e8e6dc", // 夜に浮かぶ骨白
      strokeColorHex: "rgba(15, 12, 20, 0.85)", // 暗い縁取りで暗転写真の明部でも読める
    },
    decoration: "obake", // 暗転＋ヴィネット＋おばけ＋人魂
    description: "縦書き・肝試し風の夏休み限定デコレーション",
  },
  {
    key: "zansho-2026",
    label: "残暑見舞い",
    // 立秋（2026年は8/7）以降〜8月末が残暑見舞いの時期。
    start: "2026-08-12T00:00:00+09:00",
    end: "2026-08-23T23:59:59+09:00",
    preset: {
      position: "right", // 縦書き（右）
      color: "white", // 通常どおり白文字＋黒縁取り（写真の上に直接・専用背景なし）
      size: "medium",
      font: "hui-font", // ふい字（手書きの便り風）
    },
    decoration: "hagaki", // 絵はがき風（白フチ＋切手＋消印。文字背景は無し）
    description: "縦書き・絵はがき風の残暑見舞い限定デコレーション",
  },
  {
    key: "tsukimi-2026",
    label: "お月見",
    // 2026年の中秋の名月は9/25、満月は9/26。新月（9/11）の前から始めて、満ちきった翌日まで。
    start: "2026-09-10T00:00:00+09:00",
    end: "2026-09-27T23:59:59+09:00",
    preset: {
      position: "left", // 縦書き（左）＝既存シーズンは全て右なので構図を反転させる
      color: "white", // DB列用（描画は月光色＝下の textColorHex で上書き）
      size: "medium",
      font: "hui-font", // ふい字（手書きの風情）
      textColorHex: "#f7ecc4", // 月あかりの淡い金
      strokeColorHex: "rgba(16, 22, 50, 0.85)", // 宵の紺。明るい写真でも読める
    },
    decoration: "tsukimi", // 宵の色被り＋名月（月相つき）＋薄雲＋すすき＋月見団子
    description: "縦書き・名月と月見団子のお月見限定デコレーション",
  },
  {
    key: "halloween-2026",
    label: "ハロウィン",
    // 10/31 当日の写真は翌日以降に投稿されることも多いので、文化の日（11/3）まで開ける。
    start: "2026-10-19T00:00:00+09:00",
    end: "2026-11-03T23:59:59+09:00",
    preset: {
      position: "bottom", // 横書き（下）＝既存シーズンは全て縦書きなので構図を変える
      color: "orange", // DB列用（描画はランタンの橙＝下の textColorHex で上書き）
      size: "medium",
      font: "horror-mincho", // 肝試しと同じ怖い明朝（シーズン限定フォントの再登板）
      textColorHex: "#ffb03a", // かぼちゃランタンの橙
      strokeColorHex: "rgba(34, 12, 52, 0.9)", // 夜の紫。明るい写真でも読める
    },
    decoration: "lantern", // 下辺の夕暮れ＋かぼちゃランタンの行列＋こうもり
    description: "横書き・かぼちゃランタンが並ぶハロウィン限定デコレーション",
  },
  {
    key: "momiji-2026",
    label: "紅葉狩り",
    // 関東の平地の紅葉の見頃。勤労感謝の日の3連休（11/21〜23）を含める。
    start: "2026-11-20T00:00:00+09:00",
    end: "2026-11-30T23:59:59+09:00",
    preset: {
      position: "bottom", // 横書き（下）。上辺の紅葉の天蓋と離して、写真を上下から挟む
      color: "red", // DB列用（描画は紅葉の紅＝下の textColorHex で上書き）
      size: "medium",
      font: "hui-font", // ふい字（手書きの風情）
      textColorHex: "#e8352a", // 紅葉の紅。上辺の天蓋と色を揃える
      strokeColorHex: "rgba(255, 244, 224, 0.95)", // 生成り。暗い写真でも紅の文字を縁で浮かせる
    },
    decoration: "momiji", // 上辺の天蓋の陰＋枝から垂れる紅葉＋中ほどの左右に散り葉
    description: "横書き・紅葉の枝が垂れる紅葉狩り限定デコレーション",
  },
  {
    key: "christmas-2026",
    label: "クリスマス",
    // 12月中旬の日曜からクリスマス当日までの2週間弱（ハロウィンと同じくらい）。
    // 12/25 で終え、年末年始のシーズンを 1/1 から入れる余地を残す。
    start: "2026-12-13T00:00:00+09:00",
    end: "2026-12-25T23:59:59+09:00",
    preset: {
      position: "top", // 横書き（上）。シーズン初。下辺の雪だまりと写真を上下から挟む
      color: "red", // DB列用（描画は下の textColorCycle の赤・緑の交互で上書き）
      size: "medium",
      font: "light-novel-pop", // ポップ体（シーズン初・楽しい雰囲気）
      textColorHex: "#d7263d", // 赤（textColorCycle を使わない経路の保険）
      textColorCycle: ["#d7263d", "#169247"], // クリスマスカラーの赤・緑を1文字ずつ交互に
      strokeColorHex: "rgba(255, 252, 245, 0.95)", // 雪の白。暗い写真でも赤・緑を浮かせる
    },
    decoration: "christmas", // 上辺の夜の紺＋舞う雪＋下辺の雪だまり＋右下のツリーとプレゼント
    description: "横書き・雪とツリーのクリスマス限定デコレーション",
  },
  {
    key: "newyear-2027",
    label: "お正月",
    // 元日から鏡開き（1/11。2027年は成人の日の3連休の最終日）まで。
    start: "2027-01-01T00:00:00+09:00",
    end: "2027-01-11T23:59:59+09:00",
    preset: {
      position: "right", // 縦書き（右）。直前の3シーズンが横書きなので縦に戻す
      color: "yellow", // DB列用（描画は金＝下の textColorHex で上書き）
      size: "medium",
      font: "hui-font", // ふい字（書き初めの手書き感）
      textColorHex: "#ffdc64", // 金
      strokeColorHex: "rgba(140, 14, 26, 0.95)", // 深い紅。明るい写真でも金の文字を読ませる
    },
    decoration: "shimenawa", // 上辺のしめ縄＋金箔＋左下の鏡餅とひつじ（2027年の干支）
    description: "縦書き・しめ縄と鏡餅のお正月限定デコレーション",
  },
];

const byKey = new Map<string, SeasonDef>(SEASONS.map((s) => [s.key, s]));

/**
 * デバッグ用: `DEBUG_FORCE_SEASON=<seasonKey>` を設定すると、期間に関わらずその
 * シーズンを常時アクティブ扱いにする（create のトグル表示・生成/投稿の期間チェック・
 * メール/Bot のコマンド解決すべてに効く）。サーバー側のみ参照（本番では未設定＝無効）。
 */
function forcedSeason(): SeasonDef | null {
  const key = process.env.DEBUG_FORCE_SEASON;
  return key ? getSeasonByKey(key) ?? null : null;
}

/** キーからシーズン定義を引く（期間終了後も引ける＝過去投稿の表示用）。 */
export function getSeasonByKey(key: string | null | undefined): SeasonDef | undefined {
  if (!key) return undefined;
  return byKey.get(key);
}

/** 表示用ラベル。未知キーはキーをそのまま返す。 */
export function seasonLabel(key: string | null | undefined): string {
  return getSeasonByKey(key)?.label ?? (key ?? "");
}

/** 期間の表示用ラベル（例 "7/1〜7/10"）。start/end の JST 日付部分から組む。 */
export function seasonPeriodLabel(def: SeasonDef): string {
  const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
  return `${md(def.start)}〜${md(def.end)}`;
}

/** 指定時刻に有効なシーズンを返す（無ければ null）。 */
export function getActiveSeason(now: Date): SeasonDef | null {
  const forced = forcedSeason();
  if (forced) return forced;
  const t = now.getTime();
  for (const s of SEASONS) {
    if (t >= Date.parse(s.start) && t <= Date.parse(s.end)) return s;
  }
  return null;
}

/** 指定キーのシーズンがその時刻に有効か（生成・投稿の可否判定）。 */
export function isSeasonActiveNow(key: string, now: Date): boolean {
  const forced = forcedSeason();
  if (forced && forced.key === key) return true;
  const s = getSeasonByKey(key);
  if (!s) return false;
  const t = now.getTime();
  return t >= Date.parse(s.start) && t <= Date.parse(s.end);
}
