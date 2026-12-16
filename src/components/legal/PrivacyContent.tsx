import type { ReactNode } from "react";
import { LegalTable } from "./LegalTable";

/**
 * プライバシーポリシーの本文（見出し h2 を含まない本体のみ）。
 * /privacy ページと、ログイン画面のモーダル（LegalInfoDialog）の両方から使い、
 * 内容を1箇所に集約して食い違いを防ぐ。純粋な JSX なのでサーバー/クライアント両方で利用可。
 *
 * **ここに書くのは SHAMEZO 自身が集める情報だけ。** HTTP アクセスログ、表示速度計測の
 * ビーコン、お問い合わせ、それらを預けるクラウドサービス（Cloudflare など）、開示請求の
 * 手数料は、同じ管理者の全サービスで共通なので「共通プライバシーポリシー」
 * （COMMON_POLICY_URL）に置き、ここからはリンクするだけにしている。二重に書くと、
 * 共通側を直した日に食い違う。
 *
 * 利用目的は、集める情報ごとに書く（dominion・AnyPost・Hosteka と同じ形）。
 * 情報を足すときは、何のために集めるかも一緒に書くこと。
 *
 * Cookie とブラウザ内の保存領域は、名前（キー）を全部載せる。定義が各所に散っているので、
 * 足したら手で載せること（過去に ann / not の有効期限を実装だけ変えて、ここが古いまま
 * 残っていた）。保存領域のキーは src/lib/storageKeys.ts にまとまっている。
 *
 * セッション履歴の「保存期間92日」は、src/lib/auth/loginSessionRetention.ts（定期ジョブ）が
 * 守っている。期間を変えるときは両方を直すこと。
 */

const COMMON_POLICY_URL = "https://highemerly.net/privacy.html";
const CONTACT_URL = "https://highemerly.net/contact.html";

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary hover:underline"
    >
      {children}
    </a>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="bg-muted rounded-lg p-4">
      <p className="font-medium mb-3">{title}</p>
      {children}
    </div>
  );
}

/** 「収集する個人情報」の1項目。利用目的と、集める情報の一覧を並べる */
function CollectedItem({
  title,
  purpose,
  lead,
  items,
  children,
}: {
  title: string;
  purpose: string;
  /** 一覧の前に置く説明。無ければ「収集する情報:」だけを出す */
  lead?: string;
  items: string[];
  /** 一覧の後に置く補足 */
  children?: ReactNode;
}) {
  return (
    <div>
      <p className="text-ms text-muted-foreground font-medium mb-2">{title}</p>
      <p className="text-sm text-muted-foreground mb-1">利用目的: {purpose}</p>
      <p className="text-sm text-muted-foreground mb-1">
        収集する情報:{lead ? ` ${lead}` : ""}
      </p>
      <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      {children && <div className="text-xs text-muted-foreground mt-2 space-y-1">{children}</div>}
    </div>
  );
}

export function PrivacyContent() {
  return (
    // 長いURL（国土地理院等）で min-content 幅が膨らみ、狭い端末（~320px）で
    // モーダルからはみ出すのを防ぐ。overflow-wrap:anywhere は min-content を縮めるため、
    // grid の DialogContent 内でもトラックが広がらない。min-w-0 も併用。
    <div className="space-y-4 min-w-0 [overflow-wrap:anywhere]">
      <p className="text-sm text-muted-foreground">
        SHAMEZO（以下「本サービス」）は、個人情報保護法をはじめとする関連法令を遵守し、本サービスを利用する全ての方（以下「ユーザー」）の個人情報を適切に取り扱います。そのために、以下のとおりプライバシーポリシーを定めます。本サービスの運営者を以下「管理者」といいます。
      </p>

      <Section title="個人情報とは">
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>
            本ポリシーにおける「個人情報」とは、個人情報保護法第2条第1項に定める個人情報を指します。例えば、氏名・メールアドレスなど、特定の個人を識別できる情報を指します。
          </p>
          <p>
            このほか、IPアドレスやブラウザに関する情報（User-Agent など）のように、それだけでは特定の個人を識別できない情報も、本ポリシーでは個人情報と同様に取り扱います。
          </p>
        </div>
      </Section>

      <Section title="収集する個人情報、その収集方法と利用目的">
        <p className="text-sm text-muted-foreground mb-3">
          本サービス自身は、以下の情報を収集します。HTTPアクセスによって収集する情報、表示速度計測のビーコンによって収集する情報、お問い合わせによって収集する情報は、「共通基盤における情報の取扱い」のとおりです。
        </p>
        <div className="space-y-4">
          <CollectedItem
            title="Fediverse（Mastodon / Misskey）のアカウントでのログイン時に、ログイン先のサーバーから収集する情報"
            purpose="ユーザーの認証・識別、ユーザーの表示、連携先のサーバーへの投稿とリアクション"
            lead="Mastodon、Misskey のアカウントでログインしたとき、ログイン先のサーバーから以下の情報を収集します。"
            items={[
              "ユーザーID（@example など）",
              "所属サーバー名",
              "アカウントの内部ID",
              "表示名",
              "プロフィール画像のURL",
              "認証トークン",
            ]}
          />

          <CollectedItem
            title="ログイン時にセッション履歴として収集する情報"
            purpose="ログイン状態の管理、ユーザー自身によるセッションの確認と失効、不正なログインへの対処、規約違反への対応"
            items={[
              "ログイン日時",
              "IPアドレス",
              "ブラウザに関する情報（User-Agent）",
              "IPアドレスから推定される接続元の国・地域・都市",
            ]}
          >
            <p>
              セッションの一覧は、ログイン後に設定の画面で確認でき、ユーザー自身の操作でいつでも失効させられます。
            </p>
          </CollectedItem>

          <CollectedItem
            title="ユーザーに入力していただく情報"
            purpose="画像の生成、画像およびテキストの投稿・閲覧、連携先のサーバーへの投稿、リアクション、ユーザー自身が各種情報を確認する機能の提供、規約違反への対応"
            lead="ユーザーが自分自身で入力する以下の内容に個人情報が含まれる場合、その情報を収集します。"
            items={[
              "投稿する画像",
              "投稿する画像に重ねて表示するテキスト",
              "投稿する画像の代替テキスト",
              "プロフィールの説明",
              "他のユーザーの投稿へのリアクション",
              "通報の内容",
              "ミュートの設定（ミュートした相手には表示されません）",
            ]}
          >
            <p>
              投稿の際に送信された元の画像は保存されておらず、文字を入れた後の画像のみを保存します。また、保存画像に EXIF 情報などのメタデータは含みません。
            </p>
            <p>入力した内容は、本サービスの性質上、他のユーザーなどに表示されることがあります。</p>
          </CollectedItem>

          <CollectedItem
            title="ユーザーが投稿時に明示的に希望した場合に限り、画像のEXIF情報から収集する情報"
            purpose="投稿への撮影情報・撮影場所の表示、撮影場所の地図の表示"
            items={[
              "カメラのメーカー名とモデル名",
              "撮影情報（F値・シャッター速度・ISO感度・焦点距離・レンズ名・露出補正・フラッシュ有無）",
              "撮影場所（都道府県、または都道府県と市区町村）",
            ]}
          >
            <p>
              それぞれ個別に収集を希望するかどうか選択でき、本サービスの初期設定では収集しません。撮影場所は、画像のGPS情報（緯度経度）から求めた都道府県・市区町村だけを保存し、緯度経度は保存しません。画像にGPS情報がない場合は、自分の過去の投稿で使った撮影場所から選ぶこともできます。なお、撮影日時および撮影方向（GPS方位）は、いずれの選択肢でも収集しません。
            </p>
          </CollectedItem>

          <CollectedItem
            title="メール投稿機能を利用した場合に、メールから収集する情報"
            purpose="メールによる投稿の受け付け、不正なメールの送信への対処、規約違反への対応"
            items={[
              "メールの件名・本文・添付された画像",
              "送信元メールアドレス（エンベロープFrom）",
              "差出人（ヘッダFrom）",
              "宛先（ユーザーごとの投稿用アドレス）",
              "送信元のメールサーバーのIPアドレス",
            ]}
          >
            <p>
              このうち、件名・本文・添付された画像は、「ユーザーに入力していただく情報」に相当し、同等に扱います。
            </p>
            <p>その他の情報は、一時的なログとして記録され、7日以内に消去されます。</p>
          </CollectedItem>

          <CollectedItem
            title="Bot へのメンションで投稿した場合に収集する情報"
            purpose="メンションによる投稿の受け付け"
            lead="本サービスの Bot アカウント（@pic@handon.club）宛てのメンションから、以下の情報を収集します。"
            items={["メンションの本文", "添付された画像とその代替テキスト"]}
          >
            <p>
              Bot アカウントのあるサーバー（handon.club）は、本サービスと同じ管理者が運営しています。
            </p>
          </CollectedItem>
        </div>
      </Section>

      <Section title="Cookieとブラウザ内の保存領域の使用">
        <p className="text-sm text-muted-foreground mb-3">
          ソーシャルネットワーキングサービスを提供するため、以下の用途で Cookie を使用します。ブラウザの設定により Cookie の拒否・削除を行うことはできますが、本サービスへのログイン・投稿を含む、ほぼ全ての機能が利用できなくなります。
        </p>
        <LegalTable
          caption="本サービスが使用するCookieの一覧"
          head={["Cookie名", "目的", "有効期限"]}
          rows={[
            [
              "movapic_session",
              "ログイン状態を維持するため",
              "7日間（利用のたびに延長し、ログインから最長92日間。ログアウト時に削除）",
            ],
            [
              "oauth_session",
              "Mastodonへの認証プロセスを検証し、不正ログインを防ぐため",
              "10分間（ログインの完了時に削除）",
            ],
            [
              "oauth_state",
              "Mastodonへの認証プロセスを検証し、不正ログインを防ぐため",
              "10分間（ログインの完了時に削除）",
            ],
            [
              "miauth_state",
              "Misskeyへの認証プロセスを検証し、不正ログインを防ぐため",
              "10分間（ログインの完了時に削除）",
            ],
            ["ann", "運営からのお知らせを既読管理するため", "180日間"],
            ["not", "通知を既読管理するため", "1年間"],
            [
              "wrap_offer",
              "ログインの直後に、年のふりかえりの案内を一度だけ表示するため",
              "10分間（表示した時点で削除）",
            ],
          ]}
        />
        <p className="text-sm text-muted-foreground mt-3">
          広告・ユーザーのトラッキングの目的でCookieは使用しません。サードパーティーCookieは使用しません。
        </p>
        <p className="text-sm text-muted-foreground mt-4 mb-3">
          Cookieのほか、以下の用途で、ブラウザ内の保存領域（localStorage、sessionStorage、Cache Storage）に情報を保存します。これらは保存されているだけでは本サービスのサーバーへ送信されません。
        </p>
        <LegalTable
          caption="本サービスがブラウザ内の保存領域に保存する情報の一覧"
          head={["キー", "保存先", "目的"]}
          rows={[
            ["theme", "localStorage", "表示テーマの設定を記憶するため"],
            ["shamezo:last-server", "localStorage", "前回ログインに使ったサーバー名を記憶するため"],
            ["shamezo:gallery-layout", "localStorage", "写真一覧のレイアウトの設定を記憶するため"],
            ["shamezo:recent-reactions", "localStorage", "よく使うリアクションを表示するため"],
            ["shamezo:pwa-suggest", "localStorage", "ホーム画面への追加の案内を出す頻度を調整するため"],
            ["shamezo:wrap-offer-seen", "localStorage", "年のふりかえりの案内を、この端末で一度だけ表示するため"],
            [
              "shamezo:timeline:（ユーザー名または絞り込み条件）",
              "sessionStorage",
              "一覧のページに戻ったとき、表示していた投稿とスクロール位置を復元するため（10分間）",
            ],
            ["shamezo:new-achievements", "sessionStorage", "投稿の直後に、新しく獲得した実績を表示するため"],
            ["shamezo:user-tab", "sessionStorage", "ユーザーページでタブを切り替えるときの表示効果のため"],
            ["shamezo:pref-scroll", "sessionStorage", "都道府県を選んだあと、写真一覧の位置まで移動するため"],
            ["shamezo:flash:logged-out", "sessionStorage", "ログアウトの結果を表示するため"],
            ["shamezo:post-image-v1", "Cache Storage", "投稿画像を再ダウンロードせずに表示するため（最大50件）"],
            ["shamezo:shared-image", "Cache Storage", "他のアプリから共有された画像を投稿画面に渡すため"],
          ]}
        />
      </Section>

      <Section title="外部サービスへの情報提供">
        <div className="space-y-3">
          <div>
            <p className="text-ms text-muted-foreground font-medium mb-1">Fediverse（Mastodon / Misskey）</p>
            <p className="text-sm text-muted-foreground">
              ログインおよび投稿の際、ユーザーのサーバーと連携します。特に、ユーザーが明示的に投稿操作を行った際、生成した画像・テキストは連携先のサーバーに送信されます。ユーザーが他のユーザーの投稿にリアクションの操作を行った際も、その内容が連携先のサーバーに送信されます。サーバーからは他のサーバーに投稿が配信されることがあります。各サーバーのプロフィール画像や絵文字の画像は、管理者が運営する画像配信の仕組みを通して表示するため、ページを見ているユーザーのブラウザが各サーバーへ直接接続することはありません。各サーバーのプライバシーポリシーもご参照ください。
            </p>
          </div>
          <div>
            <p className="text-ms text-muted-foreground font-medium mb-1">国土地理院</p>
            <p className="text-sm text-muted-foreground">
              国土地理院の逆ジオコーディングAPIを利用しています。ユーザーが撮影場所を投稿することを明示的に選択した場合に限り、市区町村を求めるために、画像のEXIF情報から抽出したGPS緯度経度を、本サービスのサーバーから送信します。送信する情報には、個人を特定しうる情報（ユーザー名、アカウントID、ユーザーのIPアドレス、画像など）は含みません。国土地理院のプライバシーポリシーもご参照ください。
              https://www.gsi.go.jp/GSI/puraibasi-porisi.htm
            </p>
          </div>
          <div>
            <p className="text-ms text-muted-foreground font-medium mb-1">anypost.dev</p>
            <p className="text-sm text-muted-foreground">
              ログインしていないときに画像ページから共有する場合など、ユーザーが自分のサーバーへ移動して投稿することを選んだ場合に限り、投稿画面へ移動するために、共有する本文を含むURLを開きます。この時点では投稿されず、移動先で内容を確認したうえでユーザー自身が投稿します。anypost.dev は本サービスと同じ管理者が運営しています。anypost.dev のプライバシーポリシーもご参照ください。
              https://anypost.dev/privacy
            </p>
          </div>
        </div>
      </Section>

      <Section title="共通基盤における情報の取扱い">
        <p className="text-sm text-muted-foreground">
          本サービスは、管理者が管理する共通基盤（クラウドサービスから調達したサーバー、コンテンツ配信ネットワーク、表示速度計測の仕組みなどを含みます）を利用して提供しています。共通基盤では、アクセスログを含む個人情報を取り扱います。その取扱いは「
          <ExternalLink href={COMMON_POLICY_URL}>共通プライバシーポリシー</ExternalLink>
          」に従います。
        </p>
      </Section>

      <Section title="第三者への提供">
        <p className="text-sm text-muted-foreground mb-2">
          ユーザーの同意なく第三者に個人情報を提供することはありません。ただし以下の場合を除きます。
        </p>
        <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
          <li>人の生命・身体・財産の保護のために必要で、本人の同意を得ることが困難なとき</li>
          <li>公衆衛生・児童の健全育成のために必要で、本人の同意を得ることが困難なとき</li>
          <li>国の機関もしくは地方公共団体またはその委託を受けた者が法令の定める事務を遂行するため協力が必要な場合であって、本人の同意を得ることにより当該事務の遂行に支障を及ぼすおそれがあるとき</li>
          <li>個人情報保護法その他の法令で認められるとき</li>
        </ul>
      </Section>

      <Section title="プライバシー保護、セキュリティ対策">
        <p className="text-sm text-muted-foreground mb-3">
          本サービスの管理者は、取り扱う個人情報の漏えい・滅失・毀損を防止し、安全に管理するため、必要かつ適切な安全管理措置を講じるものとします。以下はその一例です。
        </p>
        <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
          <li>投稿された画像のEXIF情報（GPS位置情報、カメラ情報など）は常に削除し、本サービスが保存・配信する画像、および連携先のサーバーへ送信する画像にメタデータが含まれないようにします</li>
          <li>カメラのメーカー名とモデル名・撮影情報・撮影場所は、投稿時にユーザーが明示的に選択した場合に限り、選択した範囲だけを保存します（オプトイン方式）</li>
          <li>Fediverse（Mastodon / Misskey）の認証トークンなど、特に機密性が高いと管理者が判断した情報は、暗号化したうえで保存します</li>
          <li>ログイン時に連携先のサーバーへ求める権限は、サービスの提供に必要な範囲に限ります</li>
          <li>セッションCookieは、ブラウザ上のスクリプトから読み取れない形式（httpOnly）で発行します</li>
          <li>ログイン中のセッションはユーザー自身が一覧で確認でき、不審なものをいつでも失効させられます</li>
          <li>IPアドレスやUser-Agentを含む「ログイン時にセッション履歴として収集する情報」は、保存期間を92日とし、保存期間を経過した情報は速やかに消去します。データベースのバックアップからも、その後おおむね1か月以内に消去されます</li>
        </ul>
      </Section>

      <Section title="ユーザーの権利">
        <p className="text-sm text-muted-foreground mb-2">ユーザーは以下の権利を有します。</p>
        <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
          <li>個人情報の開示請求</li>
          <li>個人情報の訂正・削除</li>
          <li>利用停止</li>
          <li>アカウントの削除</li>
        </ul>
        <div className="space-y-2 text-sm text-muted-foreground mt-2">
          <p>本サービスの管理者は、ユーザーがこれらの権利を行使した場合、法令に従い遅滞なく対応します。</p>
          <p>
            アカウントは、設定の画面からいつでも削除できます。削除すると、本サービスに保存した情報（投稿した画像を含みます）を消去し、Mastodon の場合は認証トークンも失効させます。データベースのバックアップからも、その後おおむね1か月以内に消去されます。連携先のサーバーへ投稿した内容は削除されないため、必要に応じて各サーバーで削除してください。
          </p>
          <p>
            開示請求の手数料などの取扱い、および共通基盤で取り扱う情報についての権利は、「
            <ExternalLink href={COMMON_POLICY_URL}>共通プライバシーポリシー</ExternalLink>
            」をご覧ください。
          </p>
        </div>
      </Section>

      <Section title="プライバシーポリシーの変更">
        <p className="text-sm text-muted-foreground">
          本ポリシーは変更されることがあります。重要な変更がある場合は、事前にサービス上でお知らせします。
        </p>
      </Section>

      <Section title="お問い合わせ">
        <p className="text-sm text-muted-foreground">
          ユーザーの権利の行使、プライバシーに関する苦情やお問い合わせは、サービス内の機能（設定の画面からのアカウント削除など）または
          <ExternalLink href={CONTACT_URL}>こちら</ExternalLink>
          からご連絡ください。
        </p>
      </Section>

      <p className="text-xs text-muted-foreground text-center">最終更新日：2026年12月16日</p>
    </div>
  );
}
