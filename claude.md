# 画像文字入れサービス / SHAMEZO

- 全て日本語で回答。
- 本番環境でも実行するコマンド（DBマイグレーション、バックフィルスクリプトなど）は、手順確認も兼ね、必ずユーザーが実行する。検証環境であっても、勝手にやらない。
- 上記にかかわらず、値の確認や値を変更しないコマンドは勝手にやる。Prisma クライアントの再生成は勝手にやる。
- 勝手に git コミットしない。
- main へは直接コミットしない。作業を始めるときにブランチを切り、PR で取り込む（[docs/development.md](docs/development.md)）。PR は自分に assign する（`gh pr create --assignee @me`）。
- PR を作るとき、利用者から見て変わることがあれば、本文に `release-note` ブロック（`add:`/`fix:`/`change:` ＋日本語の文。文体は既存のリリースノートの「〜しました。」）を書く。タグのビルドがこれでアプリ内のリリースノートを作る。サービスに触れるが利用者に見えない PR は空のブロック、docs・CI・テストだけの PR は不要（規則は [docs/development.md](docs/development.md)「アプリ内のリリースノート」）。題名と本文の残りは英語。
  - シーズン（期間限定アレンジ）を足す PR は「add: シーズン限定アレンジ「〇〇」を準備しました。」と書く（「追加しました」にしない）。期間の前にリリースするので、リリースの時点ではまだ使えないため。
- リバート時は git コマンドを使わず、ファイルをひとつひとつ修正。
- 問題は常に root cause を調べ、直接解決する。フォールバック処理を作ってごまかさない。原因がわからない、または実害があるかわからない段階で「念のため」の処理を作らない。
- コメントにはWhat/HowでなくWhyを残す。ただし、過去の pitfall および対策内容は残す。

## 公開リポジトリ
- インフラの非公開の情報（マニフェストのリポジトリ名・パス、namespace・クラスタ内の名前や IP）をコード・docs・コメント・コミットメッセージ・PR に書かない。ワークフローで要るものはシークレットに置く（Actions のログも公開される）。k8s のマニフェストとクラスタ側の手順は、非公開のマニフェストのリポジトリにある。
- コミットの作者のメールは GitHub の noreply（`3039555+highemerly@users.noreply.github.com`）にする（設定は [docs/development.md](docs/development.md)「ブランチと PR」）。

## 概要
画像に文字（コメント）を入れて生成し、Fediverseに同時投稿するWebアプリ。昔の携帯百景。
入力オプションの各値・文字レンダリングの概要は [README](README.md) 参照。

## 技術スタック
- フレームワーク: Next.js 16 (App Router) / UI: Tailwind CSS + shadcn/ui / 言語: TypeScript
- 画像処理: sharp + skia-canvas（サーバーサイド）。HEIC/HEIF入力は sharp が system libvips（libheif/libde265）経由でデコード

## ページ名称
- `/` → トップページ
- `/dashboard` → メニュー／ダッシュボード
- `/create` → 投稿ページ
- `/u/[username]` → ユーザーページ（`/calendar` カレンダー・`/achievements` 実績・`/status/[imageId]` 画像詳細）
- `/public` → 公開タイムライン
- `/favorite` → リアクション一覧（自分がリアクションした写真）
- `/wrap/[year]` → 年のふりかえりの入口（作成）・`/wrap/[year]/[slug]` ふりかえりページ（URL を知っている人だけが見られる）

## ドキュメント索引
必要になった領域を触るときに読む。CLAUDE.md には常時必要な要点のみ記載。

| ドキュメント | 内容 |
|---|---|
| [docs/architecture.md](docs/architecture.md) | 3-tier構成（web/worker-front/compute）・ルート境界・ヘルスチェック・**HEIC/sharpソースビルド**・本番DBマイグレーション |
| [docs/api.md](docs/api.md) | 各APIエンドポイント（generate / post / ingest/email / reactions / calendar 等） |
| [docs/posting.md](docs/posting.md) | メール投稿・Bot（メンション）投稿・投稿ソース(source)・公開範囲(visibility)・**出力形式（保存=AVIF / Mastodon送信時のみJPEG）** |
| [docs/ui.md](docs/ui.md) | レスポンシブ(PC/モバイル)・ボタンカラー(primary/brand)・共通セレクター(SegmentControl)・画像リトライ表示 |
| [docs/text-rendering.md](docs/text-rendering.md) | 文字配置・フォントサイズ・影・EXIF・代替テキスト(ALT)の配管 |
| [docs/features.md](docs/features.md) | Fediverse認証・カレンダー・**日付の区切り（記録日）**・未投稿リマインダー・実績/通知・年のふりかえり（Wrap）・PWA |
| [docs/reply.md](docs/reply.md) | リプライ（スレッド）: `Image.replyToId`・Web「スレッドに投稿」/Bot・メール「連」・Fediverse上の接続と繋げられないケース・ミュート・通知 |
| [docs/favorite.md](docs/favorite.md) | リアクション（Mastodon favourite / Misskey reaction連携）のマージ表示・絵文字・TTL・定期同期・取り消し反映など全仕様 |
| [docs/periodic-jobs.md](docs/periodic-jobs.md) | 定期ジョブ（graphile-worker crontab内蔵の15分毎メンテ） |
| [docs/SETUP.md](docs/SETUP.md) | 環境構築 |
| [docs/development.md](docs/development.md) | 開発フロー（ブランチ → PR・main の ruleset・ローカル hook・依存更新（Renovate）・リリース手順） |
| [src/lib/achievements/README.md](src/lib/achievements/README.md) | 実績の追加手順・不変条件 |

## 常に守るルール

### アーキテクチャの境界（詳細: [docs/architecture.md](docs/architecture.md)）
- 同一イメージを `COMPONENT_ROLE`（`web`｜`worker-front`｜`compute`、未設定=ローカルall-in-one）で起動分離。
- **worker-front は sharp/skia を呼ばない**（必ず1Pod）。画像生成は compute の内部API（render/finalize/transcode）へ委譲。
- Next standalone は全ルートをboot評価するため、**画像処理ルートは sharp/skia を handler内 dynamic import 必須**（非画像podで常駐させない）。
- **compute を呼ぶルートは worker-front 配信のパスに置く**（`/api/v1/generate`・`/api/v1/post/*`・`/api/v1/ingest/*`・`/api/v1/calendar/collage/*`）。web には `COMPUTE_SERVICE_URL` を渡しておらず NetworkPolicy でも到達不可。再投稿が `/api/v1/post/repost/[id]` にあるのはこの制約による。

### UI（詳細: [docs/ui.md](docs/ui.md)）
- **レスポンシブ**: PC/モバイルは同一ページで別レイアウト。境界は `md`（768px）、判定は原則CSSのみ。PCは右レール（`md:pr-[60px]`＝`RAIL_COLLAPSED`と一致）・モバイル/standaloneは下部ナビ。ページ幅は `container mx-auto px-4 max-w-6xl`。
- **ボタンカラー**: `primary`（neutral黒/白＝一般ボタン。shadcn既定）と `brand`（ピンク＝主役CTAのみ）を区別。迷ったら primary。
- **共通セレクター**: 選択トグルは必ず [SegmentControl.tsx](src/components/SegmentControl.tsx) を使う（手書き複製禁止）。ドロップダウン `ui/select` は基本使わない。
- **画像表示**: 原本表示は [RetryImage](src/components/gallery/RetryImage.tsx)、アバター等の小画像は [RetryImg](src/components/RetryImg.tsx)（iOS一過性失敗を同一URLで最大2回リトライ・バスター禁止・失敗時は灰プレースホルダ）。サムネ（`Image.thumbnailKey`＝128px WebP・投稿時 [thumbnail.ts](src/lib/thumbnail.ts) で生成。通知/地図/前後ナビの小プレビューで使用）は縮小表示でデコードが軽く**リトライ不要**＝原本を出す箇所だけがリトライ対象。なお一覧グリッドの [ThumbnailImage](src/components/gallery/ThumbnailImage.tsx) は名前に反し原本をCSS縮小表示（保存サムネは使わない）。

### 文字配置・生成（詳細: [docs/text-rendering.md](docs/text-rendering.md)）
- 位置 上/下＝横書き左揃え・幅超過で改行。左/右＝縦書き上揃え・高さ超過で次列（右→左）。縦書きは句読点/括弧の回転あり。
- フォントサイズは短辺 `Math.min(w,h)/14` 基準・下限14/上限500px、係数 小0.75/中1.0/大1.4/特大2.35。
- 全文字に影（薄色→黒影・濃色→白影）。EXIF Orientationで自動回転し、出力時にGPS/カメラ等メタは削除。
- 代替テキスト(ALT)は `altText` を1本の配管で通す（`/api/v1/generate`には送らず`/api/v1/post`のFormDataのみ）。

### リアクション（詳細: [docs/favorite.md](docs/favorite.md)）
- **情報源は2系統**: オーナーインスタンスのキャッシュ（`Image.fediverseCount`/`reactionTotalsCache`/`favoritersCache`）＋ SHAMEZO の `Reaction` テーブル。**表示は必ず [`mergeReactions`](src/lib/reactions/merge.ts) を通す**（件数・ユーザー一覧・閲覧者状態を1本で組む＝表示とDB件数のズレ防止）。
- お気に入り（❤）はリアクションの一種で正規化キー `FAVOURITE_KEY=❤`（[emojiKey.ts](src/lib/reactions/emojiKey.ts)）。**Mastodonは連合上 favourite しか送れない**ため選べるのはUnicode絵文字＋SHAMEZO独自カスタム絵文字（`:name@shamezo:`・管理者が `/admin/emojis` で登録）・絵文字の別はSHAMEZO DBにだけ残る（連合には❤として伝播）。Misskeyは自サーバーのカスタム絵文字（`:name@host:`）も可。
- **押した直後の表示は楽観更新**（[applyViewerReaction](src/lib/reactions/optimistic.ts)）で先に組み、APIレスポンス（確定値）で置き換える。書き込みは外部往復で数秒かかるため。組み立て規則（並び・件数）は `mergeReactions` と一致させる。
- 書き込みは本人トークンでFediverseへ送ってからDB記録（絵文字の付け替えだけでも毎回送る＝DB行があっても連合側に残っている保証は無いため）。オーナー側で取り消されたら**閲覧時(GET)・定期同期でSHAMEZOからも除去**（`reconcileRemovals`・40件フル/連合遅延はガード。操作直後の同期だけ対象外）。
- `src/lib/reactions/*` は sharp/skia 非依存＝worker-front から呼んで安全。
- リアクション起点の実績（押した／獲得した）は投稿フックでは確定しないため、**リアクションAPIの書き込みと `favoriteCount` を更新した瞬間からだけ**評価する（[reactionTriggers.ts](src/lib/achievements/reactionTriggers.ts)。増設禁止＝二重評価になる）。

### リプライ（スレッド）（詳細: [docs/reply.md](docs/reply.md)）
- **ミュート・削除・取り下げは読み取り時に落とす**（書き込みでは拒否しない＝ミュートされた側にバレない）。親の削除は `replyToId` の SET NULL で痕跡なく単独投稿に戻す。
- 「連」の繋ぐ先は必ず投稿者本人（`findLatestOwnImageId` が userId で絞る）。Bot・メールは送信者ごとの `queueName` で直列化して順序を保つ。
- Fediverse 上で繋げられないときは単独投稿にし、`ReplyLink.reason`／`replyDropped` で原因を残して `threadBroken` で利用者に知らせる（黙らない）。
- 投稿は全経路（web・メール・Bot・再投稿）「先に保存 → 投稿」。保存後の処理は publishImage の `afterSaved` に足す（以前の先保存／先投稿の2分岐で片方だけ漏れた。ALT で実例あり）。

### 皆勤賞の穴埋め（詳細: [achievements/README](src/lib/achievements/README.md)「特殊: 皆勤賞」）
- 2026-10 分から**穴埋めポイント制**（1pt=1日・月ごと・持ち越し不可・翌月10日締切・全ユーザー手動）。2026-09 以前の月の旧ルール（固定上限3/4日・自動穴埋め）は締切済みで、自動穴埋めのコードと `User.autoMakeup` は撤去済み（過去月の👑判定と表示のため、固定上限 `perfectMonthGrace` と割当は残す）。
- **donor（穴を埋める写真）は締切までなら翌月1〜10日の投稿でもよい**（`Image.makeupTargetMonthDelta`＝0同月/-1前月。規則は [donor.ts](src/lib/makeup/donor.ts) が単一ソース）。月末日を忘れた人だけが救済不能になる非対称を無くすため。ポイント制の月だけ。**1日1donor は月をまたいで共有**（共有しないと1回のダブル投稿で2日ぶん埋まる）。読む側は `donorRange` で読み `filledHoleOf` で振り分け、**対象月の外の行は donor としてだけ効かせる**（11/3 を 10/3 の投稿として数えない）。
- **その月の上限は必ず [`resolveMakeupCap`/`resolveMakeupLimits`](src/lib/makeup/ledger.ts) で解決**して `perfectMonth.ts` に渡す（`perfectMonthGrace` を直接呼ばない＝旧ルールの月にしか正しくない）。
- ポイント台帳（`MakeupPointGrant`）は**付与のみ・追記のみ**。消費は `Image.makeupTargetDay` から導出する（消費を別に持たない）。剥奪・マイナス補正は禁止（過去月の👑が揺れる）。
- 実績付与は `grantAll` を通す（実績ptの付与フックがそこにだけある）。月間投稿日数（10日・20日・[monthDays.ts](src/lib/achievements/monthDays.ts)）は実績ptの対象外・穴埋めは数えない。皆勤賞が不可能になった月は案内をこの目標に切り替える。同じ月の上位（皆勤賞・20日）に吸収された分は行を残したまま表示・金銀・XP・/stats から外す（実績を数えるときは `withoutAbsorbedMonthDays` を通す）。

### API（詳細: [docs/api.md](docs/api.md)）
- レート制限: プレビュー生成(`/api/v1/generate`)はIP単位のスライディングウィンドウ（[rateLimit.ts](src/lib/rateLimit.ts)）、投稿(`/api/v1/post`)はユーザー単位でDB履歴ベース（[postRateLimit.ts](src/lib/postRateLimit.ts)・15分/24時間の2窓、24時間は直近1週間の投稿数で上限が上がる）。閾値定数は将来env切り出し予定。処理タイムアウト30秒（超過で504）・レスポンスにContent-Lengthを含む。
- エラー形式は `{ success:false, error:{ code, message, suggestion?, requestId? } }`。
- 利用者が決められるホスト（ログインした Fediverse インスタンス・リモートの添付画像など）への通信は素の `fetch` でなく [`remoteFetch`/`safeFetch`](src/lib/security/ssrf.ts) を使う（接続の直前に接続先IPを検査＝リダイレクト先・DNS の再バインドで内部へ届かせない）。

### テスト / CI
- **Vitest**（`environment: node`・`globals: true`・alias `@`＝[vitest.config.ts](vitest.config.ts)）。テストは対象と**同じ階層に併置**（`src/**/foo.ts` → `src/**/foo.test.ts`）。書式は `describe`/`it`/`expect`、`it` の説明は日本語。
- **対象は純粋ロジック（`src/lib/**`）と API ルート（`src/app/api/**`）**。IO/インフラ層（db/compute/storage/queue/periodic/pwa/bot/fonts）はモックコスト過多で**unit対象外と割り切る**。
- **画像の実描画はunitで呼ばない**。`overlay/stamp/neon/rotate/format/fonts/seasons/calendarCollage` は skia 実描画が要るため **ゴールデン画像テスト**（`*.golden.test.ts`）で別建て。実行は本番同一Dockerでのみ（`npm run test:golden`）。unit の vitest からは除外し、CI では別ジョブ（[golden.yml](.github/workflows/golden.yml)）で回す。
- **APIルートのテスト**: 境界（DB/ストレージ/Fediverse/compute/逆ジオコーディング等）を先頭で `vi.mock` して外部を一切読ませず、`import { POST } from "./route"` → `vi.mocked()` で型付きに扱う（例: [post/route.test.ts](src/app/api/v1/post/route.test.ts)）。
- **CI**（[ci.yml](.github/workflows/ci.yml)→[checks.yml](.github/workflows/checks.yml)・[golden.yml](.github/workflows/golden.yml)・[e2e.yml](.github/workflows/e2e.yml)）: main 以外のブランチ push で、**差分が影響しうるジョブだけ**回す（判定は [ci-targets.sh](.github/scripts/ci-targets.sh)。`src/**`・依存・ビルド設定は3つとも、ドキュメント・`release/*` は無し）。main の必須チェックは結果をまとめた `ci-result` だけ。main への push では回さず、**タグ push（Actions の Tag a release でも同じ）で docker-build.yml が checks・golden・e2e（push 済みイメージ）を全部通してから**デプロイの PR を出す。本番イメージの push はタグ時だけ。詳細は [docs/development.md](docs/development.md)「CI」。checks は`npm ci --ignore-scripts`（sharp/skiaのネイティブビルドをスキップ）＋`prisma generate` で回すため、**unitテストが sharp/skia を import すると CI が壊れる**（純粋ロジックのみに保つ）。
- **E2E スモーク**（[e2e/](e2e/)・Playwright）: 本番イメージを [e2e/compose.yml](e2e/compose.yml) で起動し、主要ページが 200・JS 例外/CSP 違反なし、`/api/v1/generate` が JPEG/HEIC で通るか、偽 Fediverse サーバー（[e2e/fakeverse/](e2e/fakeverse/)・mastodon.test / misskey.test）へのログインと投稿（Mastodon へは JPEG・Misskey へは AVIF・本文・公開範囲）だけを見る。ネットワークは SSRF ガードを通すため TEST-NET（198.51.100.0/24）、S3 は versitygw（MinIO はイメージ配布終了）。**画面操作（クリック・入力）は入れない**（壊れやすいため・軽いテストに留める方針）。手元での実行手順は compose.yml 冒頭。
- ローカルは `npm test`（=`vitest run`）／`npm run test:watch`／`npm run test:coverage`。**変更後は `npm test`・`npm run lint`・`npm run typecheck` を通す**。カバレッジ母数は lib＋api（実描画・インフラは意図的に除外し「本当の穴」だけ可視化）。

### RSCプリフェッチ（`?_rsc=` クエリ）
App Router の `<Link>` はビューポート進入で RSC ペイロードを自動プリフェッチし、グリッドで大量リクエストを生む。**原則すべてオプトアウト**する。
- `next/link` を直接 import せず必ず `import Link from "@/components/Link"`（[Link.tsx](src/components/Link.tsx)、`prefetch={false}` 既定のラッパー）を使う。ホバー/フォーカスで先読みされるのでクリック体感は維持。
- 主要動線だけ `<Link prefetch>` でオプトイン。**同一URLは1箇所だけ** prefetch（複数だと同時発火でキャッシュミスし重複リクエスト）。
- 現在のオプトイン箇所は `/u/[username]` タブ・`/dashboard` の「あなたの情報」。メニューは共有スライドメニュー（[AppMenu.tsx](src/components/layout/AppMenu.tsx)）に統合済みで既定 prefetch 無効。

### タイムライン更新（reconcile / PTR / 画像キャッシュ）
一覧（`/public`・同じサーバー・`/favorite`・`/u/[username]/photos`）は共通フック [useInfiniteImages.ts](src/hooks/useInfiniteImages.ts)。
- 更新は **reconcile 型**（最新ページで head を作り直し・古い tail は維持）。prepend だと削除/編集が消えず残るため。ロジックは [`reconcileTimeline`](src/lib/pagination.ts)。永続化は [useTimelinePersistence.ts](src/hooks/useTimelinePersistence.ts)（sessionStorage・復元後 reconcile）。可視化は `.tl-enter`・「N件の新着」ピル・PTR完了✓。
- **カスタムPTR**（[PullToRefresh.tsx](src/components/PullToRefresh.tsx)・layout に1個）は **standalone PWA 限定**（iOSはネイティブPTR無し／Androidは全リロードのため自前化。タブは触らない）。一覧は `useRegisterPullToRefresh(refresh)` で in-place 更新、他ページは `location.reload`。Android ネイティブPTRは `overscroll-behavior:contain` で抑止。
- **SW画像キャッシュ**（[public/sw.js](public/sw.js)）: iOS が画像を退避し再DLするため、投稿画像をパス `/YYYY/MM/DD/` で CacheFirst（FIFO50・cors非opaque）。

### ブラウザストレージのキー
- localStorage / sessionStorage / Cache Storage のキーは**必ず [storageKeys.ts](src/lib/storageKeys.ts) に定義**して import する（使用箇所へのベタ書き禁止＝同じキーが複数箇所に散ると片方だけ直したとき無言で壊れる）。命名は `shamezo:` + kebab-case・階層は `:` 区切り。
- 例外はテーマの `theme`（next-themes 既定キー。改名すると全ユーザーのテーマが飛ぶ）と、ES import できない [sw.js](public/sw.js)（同名定数を自前で持つ＝変更時は両方直す）。

### CSP（nonce）
- `script-src` はリクエストごとの nonce で許可（`'unsafe-inline'` なし。[csp.ts](src/lib/security/csp.ts)・[proxy.ts](src/proxy.ts)）。**全ページが動的描画であることが前提**（root layout が Cookie を読むため現状は全ルートが動的）。静的ページ（`force-static`・`generateStaticParams` だけで完結する SSG 等）を作るとそのページのスクリプトがすべて止まる。
- 自前のインライン `<script>` には layout で `headers().get("x-nonce")` の nonce を付ける（Next.js 自身のスクリプトには自動で付く）。

### プライバシー制御
- `User.blockCrawlers` フラグで検索（noindexメタ）とAI Bot（robots.txt Disallow）をユーザー単位制御・`revalidateTag`で即反映。
- **ログイン履歴（IP 入り）の92日はプライバシーポリシーの約束。** 守るのは定期ジョブ `login-session-purge`（[loginSessionRetention.ts](src/lib/auth/loginSessionRetention.ts)）。期間を変えるならポリシーの文面も変える。

### 日時
- **ユーザーの「日」「月」（カレンダー・皆勤賞・穴埋め・連続投稿・日/月で数える実績・/stats）は記録日で判定**。投稿の日は `Image.postDate`（保存時に確定・書き換えない）、今日は持ち主の区切り（0〜4時・ユーザーごと）で決まる [dayClock.ts](src/lib/dayClock.ts)（サーバーは [dayClock.server.ts](src/lib/dayClock.server.ts) の `loadToday`）。`createdAt` から JST の日付を計算し直さない（ESLint で import 禁止・生 SQL の `AT TIME ZONE` は admin 以外禁止のテストあり）。詳細: [docs/features.md](docs/features.md)「日付の区切り」。
- 時計どおりに判定するもの（早起き・書き初め等の実績・管理画面の時系列・シーズン）は JST（`jstCalendarDateOf`／`toJstHour`）。全員共通の月次処理は `LATEST_CLOCK`（4時区切り＝全員がその日に入った後）で判定。`new Date().getMonth()` は本番UTCで前月を返すので使わない。
