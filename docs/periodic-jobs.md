# 定期ジョブ

15分ごとの定期メンテナンス（以前は30分。未投稿リマインダーが時間帯の中で取りこぼしを拾い直せるように短くした。どのサブジョブも周期に依存しない）。**graphile-worker の crontab で worker-front 常駐ランナー自身が `periodic` タスクを enqueue** する（k8s CronJob・curl Pod・cloudflare 経由の HTTP 往復は無し＝完全にプロセス内部へ閉じている）。worker-front は必ず1Pod のため発火重複なし。

- 単一ディスパッチャ `periodic`（[tasks.ts](../src/lib/queue/tasks.ts)）が複数サブジョブを順に回す。実体は [src/lib/periodic/index.ts](../src/lib/periodic/index.ts) の `runPeriodicJobs()`。各サブジョブは try/catch で隔離（1つ失敗しても他は続行）。crontab 文字列は [src/lib/queue/index.ts](../src/lib/queue/index.ts) の `CRONTAB`。

## 現状のサブジョブ
- `mention-poll`: メンション取りこぼし回収（since_id ポーリング→`process-mention` を enqueue。dedup は jobKey=mention:statusId）。
- `tmp-cleanup`: オブジェクトストレージ `tmp/` の一時ファイルを30分経過で削除。メール投稿の元画像は producer が `tmp/email/{uuid}` に保存し worker が成功時のみ削除するため、投稿失敗（リトライ上限超過等）で残留する分を回収する。実装は `listExpiredObjects`（[storage.ts](../src/lib/storage/storage.ts)・LastModified判定）＋ `deleteImage`。出力画像/サムネは `{year}/{month}/{day}/` プレフィックスなので混在しない。
- `favorite-sync`: リアクションのフォールバック同期。画像詳細ページが一度も開かれない投稿は閲覧時（GET）の同期に乗らないため、ここで拾う。オーナー側で取り消されたリアクションの反映（`reconcileRemovals`）も兼ねる。発火条件・バックオフ・停止条件は入り組んでいるので [リアクション仕様](./favorite.md) を正とする。
- `mute-cleanup`: 期限切れミュート行の削除（`expiresAt=null` の無期は残す）。表示・除外は期限切れ行が残っていても正しく動くので、肥大防止のための掃除。
- `login-session-purge`: 保存期間（92日）を過ぎたログイン履歴（`login_sessions`。IP・User-Agent・接続元を持つ）を全ユーザー分削除。**プライバシーポリシーの約束**（セッション履歴は92日で消去）を守るための処理なので、止めない・期間を延ばさない。以前はログインのたびに本人分だけ消していたため、ログインしなくなった人の履歴が残り続けた。行を消すとその jti の Cookie も認証を通らなくなり、「ログインから最長92日」がちょうど守られる（スライディング更新は92日で延長を止めるが、最後の7日窓が Cookie に残るため）。実装は [loginSessionRetention.ts](../src/lib/auth/loginSessionRetention.ts)。
- `makeup-points`: 皆勤賞の穴埋めポイントの月次付与（2026-10 分から）。`favor-monthly`（FAVOR_SERVERS 所属へ当月+1pt）と、11日 4:00 JST 以降の `monthly-catchup`（先月からいて先月が皆勤でなかった人へ当月+1pt）と、期間中のイベント（[events.ts](../src/lib/makeup/events.ts)）の付与。crontab は UTC 基準なので「1日／11日」は cron 式で書かず、ジョブ内で日付を見る。日付は**全員共通の時計（4時区切り `LATEST_CLOCK`）**で見て、付与は全員が同じ月にいる間（1日 4:00〜月末 24:00 JST）だけ行う。月は人によって始まる時刻が違う（[日付の区切り](./features.md#日付の区切り) 0〜4 時）ため、1日 0:00〜4:00 に前月分を配ると区切りの遅い人の終わった月が動き、catchup を全員の締切より前に配ると二重取りが成立する。「その日以降で当月の台帳行が無ければ付与」なので、ジョブ停止で日付を跨いでも次の実行で拾い、二重付与は台帳の一意制約が弾く。catchup の「先月が皆勤でない」は Achievement 行ではなくデータから再計算し、皆勤ならここで👑を確定付与する。1回あたり理由ごとに200人まで。実装は [monthlyGrants.ts](../src/lib/makeup/monthlyGrants.ts)。
- `monthly-collage`: 月初に、先月カレンダーに写真がある（公開・非表示でない投稿がある）ユーザーへ「先月の月次画像を作れます」通知（`monthly-collage`）を作る。通知からは先月のカレンダーを月次画像のダイアログを開いた状態で表示する（`?collage=1`）。`makeup-points` と同じく cron 式で1日を書かず、全員共通の時計で「当月に入っていて（1日 4:00 JST 以降）先月分が未送信なら送る」。先月に写真があるかは記録日（`post_date`）で見る。二重作成は決定的な通知 id（`monthly-collage-<userId>-<YYYY-MM>`）で弾く。1回あたり200人まで。実装は [monthlyCollageNotifications.ts](../src/lib/notifications/monthlyCollageNotifications.ts)。
- `wrap-invite`: 年のふりかえり（[機能の仕様](./features.md#年のふりかえりwrap)）の案内の通知（`wrap-invite`）を、案内の期間（締め日の翌日 4:00 JST＝全員の締め日が終わった時刻〜期限。[config.ts](../src/lib/wrap/config.ts)）だけ作る。対象は、期間内の公開投稿が2枚以上ある人全員（作成済みかでは絞らない）。`monthly-collage` と同じく「期間中でまだ送っていなければ送る」ので、デプロイ後の最初の実行から配り始める。二重作成は決定的な通知 id（`wrap-invite-<userId>-<year>`）で弾く。1回あたり200人まで。実装は [wrapInviteNotifications.ts](../src/lib/notifications/wrapInviteNotifications.ts)。
- `reminder-dispatch`: 未投稿リマインダー（[機能の仕様](./features.md#未投稿リマインダー)）。JST 19〜22時台だけ、その時間帯を選んだ人のうち今日（記録日）に投稿が無い人の台帳（`bot_reminders`）を作り、送信ジョブ `reminder-send`（maxAttempts=1）を時間帯の頭+55分までに散らして積む。時間帯の中で4回（:00/:15/:30/:45）動くが、台帳の一意制約で1人1日1通。92日を過ぎた台帳の削除も毎回行う。実装は [dispatch.ts](../src/lib/reminder/dispatch.ts)。
- `queue-cleanup`: 参照するジョブが無くなった名前付きキュー（`graphile_worker` の job_queues 行）の削除（`cleanup({ tasks: ["GC_JOB_QUEUES"] })`）。Bot・メール投稿は「連」（[リプライ仕様](./reply.md)）の 1→2→3 の順を保つため送信者ごとの `queueName` で直列化しており、キュー行が送信者の数だけ残るため。

## graphile-worker のスキーマ更新
`graphile_worker` スキーマを作る・更新するのは **`run()` を呼ぶ worker-front だけ**。producer（web）が使う `makeWorkerUtils` は migrate せず、既存スキーマへ `add_job` するだけなので、producer 側のバージョンがずれていても enqueue は通る。

メジャー更新には破壊的マイグレーションが入りうる（0.16→0.17 の `000019`）。適用後は旧バージョンが `Database is using Graphile Worker schema revision ... It would be unsafe to continue` で**起動を拒否する**ため、取り残しは無言では壊れず必ず表面化する。

worker-front の Deployment は既定の RollingUpdate だと `replicas: 1` でも新Podが先に立ち上がって一瞬2重になるが、**通常のローリングアップデートで進めてよい**。新旧ランナーが重なっても壊れないことは 0.16→0.17 で確認済み:

- ロック回収は時間ベース（`locked_at < now() - interval '4 hours'`）のみで、「相手のプールが死んでいそうだから奪う」経路が無い＝数十秒の重なりで二重実行は起きない。
- cron の発火は `_private_known_crontabs` の `last_execution` で DB 排他され、`returning` で行を受け取ったプールだけが enqueue する＝Podが2つでも `periodic` は二重に積まれない。
- SIGTERM は graphile-worker 自身が拾って `gracefulShutdown` する＝旧Podの処理中ジョブは解放され新Podがリトライする。
- producer は migrate もバージョンチェックもしないので、web 側が旧バージョンのままでも enqueue は通り続ける。

ただしこれは**スキーマ自体が変わらなかった場合の結論**。次のメジャー更新では移行SQLの中身（`node_modules/graphile-worker/sql/` の新規ファイル）を必ず読み、実体のある DDL が入るなら worker-front を 0 に落としてからデプロイする。

## 新しいサブジョブの足し方
`periodicJobs` 配列に1要素足すだけ。日付で動くジョブ（毎月1日など）は、cron 式ではなくジョブ内で日付を判定し、「その日以降で未処理なら実行」＋DBの一意制約で冪等にする（`makeup-points` が前例）。ユーザーの「月」に関わる処理は、全員共通の時計 `LATEST_CLOCK`（[dayClock.ts](../src/lib/dayClock.ts)）で判定する（全員がその日に入ってから動かすため）。
