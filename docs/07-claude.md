# Claudeでの生成

生成に使うAIとしてClaudeを選んだときの、規約、課金、分離、呼び出し方を定めます。2027年1月1日に、公式文書と、Windows 11、Claude Code 2.1.358で確かめました。文書や版が変わったら、確かめ直します。

## 1. 方針

- 利用者が自分で入れた、改変していないClaude Code（`claude`）を呼ぶ。アプリには同梱しない。
- ログインは `claude auth login --console` だけを使う。料金は、利用者のClaude Consoleの組織に、使った分だけかかる。アプリは支払いを仲介しない。
- Pro、Max、Team、Enterpriseなどの契約のログインでは生成しない。APIキーの入力欄は作らない。
- 初期値はCodex。失敗しても、別のAIへ切り替えない。

## 2. 規約の根拠

| 決まり | 出典 | このアプリでの扱い |
|---|---|---|
| Claudeとやり取りする製品を作る開発者は、ConsoleのAPIキー認証か、対応するクラウドを使う | [Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance) の Authentication and credential use | Consoleのログインだけを使う |
| 他社の開発者が、自分のアプリでClaude.aiのログインを提供することや、利用者に代わって契約の枠へ要求を流すことは認められない | 同上 | 契約のログインなら生成を断る。ログインのボタンは `--console` だけ |
| Claude.aiの認証情報やトークンを、集めない、保存しない、仲介しない | 同上 | 認証情報のファイルを読まない。CLIの出力は種類だけを見分けて捨てる |
| 製品の中で動かすときは、Commercial Termsに同意し、プログラムを改変せず、備わっているログインの方法を外したり制限したりしない。利用者の料金を肩代わりや再販しない | 同じページの Can customers offer Claude Code in their products? | 改変しない。ログインの方法を制限する設定（`forceLoginMethod` など）も渡さない。料金は利用者に直接かかる |
| 製品名やロゴに使わず、提携や推奨と見える書き方をしない | 同上 | 文字で「Claude」「Claude Code」と書くだけにし、ロゴを使わない |

**読み方が分かれる点。** 4行目の「ログインの方法を制限しない」と、2行目の「契約の枠へ流さない」は、このアプリのようにConsoleだけを受け付ける作りでは、どちらを先に読むかで結論が変わりえます。ここでは、開発者にConsoleを求める2行目を優先し、Claude Code本体の機能には手を加えない形にしました。法律の専門家の判断ではありません。ほかの人へ広く配る前や商用にする前に、オーナーがCommercial Termsを読み、必要ならAnthropicに問い合わせてください。

**会社のSSO。** 使えます。[公式の案内](https://support.claude.com/en/articles/13132885-setting-up-single-sign-on-sso) に、SSOはTeam、Enterprise、Consoleの組織で使えるとあり、[Authentication](https://code.claude.com/docs/en/authentication) のConsoleの設定の手順にも載っています。Consoleの組織の管理者が先に設定します。このアプリから実際にSSOで進めた確認は、まだしていません。

## 3. ログインの見分け方

生成のたびに、料金がかかる前に `claude auth status` を調べます。生成するのは「Console」だけです。

| `claude auth status` の出力 | 扱い |
|---|---|
| `authMethod` が `api_key` で、`apiKeySource` が `/login managed key` | Console。生成する |
| `authMethod` が `oauth_token` で、`--text` の1行目が `Profile: credentials-file` で始まり、`user_oauth` を含む（キーを作らないConsoleのログイン） | Console。生成する |
| `authMethod` が `claude.ai`（ほかのログインが一緒にあるときも） | 契約。生成しない |
| 環境変数のキーやトークン、`apiKeyHelper`、Bedrockなど | その他。生成しない |
| 読み取れない、応答がない、`configDirectory` がアプリ専用の場所と違う | 確認できない。生成しない |

どの行も、本物のClaude Codeに、一時フォルダーとダミーの値を渡して確かめました。`claude auth login --console` が2つの方式のどちらで保存するかは、文書に書かれていません。どちらでも動くようにしています。

## 4. 普段のClaude Codeとの分離

アプリ専用の場所は、Windowsでは `%LOCALAPPDATA%\SimplePdfMaker`、ほかでは `~/.local/share/SimplePdfMaker` です。選んだAI（`settings.json`）もここに置きます。環境変数 `SIMPLE_PDF_MAKER_HOME` で変えられます。

| 環境変数 | 分かれるもの |
|---|---|
| `CLAUDE_CONFIG_DIR` | 設定、履歴、契約のログイン（`.credentials.json`）、Consoleのキー（`.claude.json`） |
| `ANTHROPIC_CONFIG_DIR` | キーを作らないConsoleのログイン。`CLAUDE_CONFIG_DIR` だけでは分かれず、`%APPDATA%\Anthropic` に入ると文書にある |

- 利用者のフォルダーの代わりに、偽の契約のログイン、キー、プロファイル、設定を置いたフォルダーを用意し、本物のClaude Codeで状態確認とログアウトをした。アプリ専用の場所からはログインが消え、偽の普段の場所は1バイトも変わらなかった。
- 渡す環境変数は、`claude.py` の `KEEP` にある名前だけ。`ANTHROPIC_API_KEY`、`ANTHROPIC_AUTH_TOKEN`、`CLAUDE_CODE_OAUTH_TOKEN`、Bedrockなどの指定は、知らない名前のものも含めて渡らない。
- 利用者のClaude Codeを勝手に更新しないよう、`DISABLE_AUTOUPDATER` を付ける。
- `claude auth logout` が成功と返しても、`ant auth login` が書いたログインは残る。ログアウトの後に状態を調べ、残っていれば失敗として知らせる。
- 会社の管理者がPC全体に置いた設定（managed settings）は、外せないので効く。

## 5. 呼び出し方

`ai.py` が、指示文、時間切れ、中止、返答の検証を、Codexと同じ処理で行います。違うところだけを `claude.py` の `Run` が持ちます。指示文はCodexと同じです。

ログインの確認に30秒答えがなければ、1回だけ聞き直し、それでもなければ、ログインの問題とは分けて「応答に時間がかかっています」と知らせます。生成は始めないので、料金はかかりません（[実装観点](02-implementation.md) の4.1）。

| 指定 | 理由 |
|---|---|
| `-p`、`--input-format stream-json`、`--output-format stream-json` | 指示と画像を標準入力で渡す。引数に資料の内容を入れない |
| `--restricted`、`--setting-sources ""`、`CLAUDE_CODE_DISABLE_CLAUDE_MDS` | 利用者やフォルダーの設定、hooks、プラグイン、`CLAUDE.md` を読まない |
| `--tools ""`、`--disable-slash-commands`、`--no-chrome` | ファイル、コマンド、Web、スキル、ブラウザーのツールを外す |
| `--strict-mcp-config`、`--mcp-config`、`--allowedTools` | `slide_tools.py` のツールだけを渡し、それだけを許す |
| `--permission-mode dontAsk` | 許していない操作は、聞かずに断る。確認を飛ばすオプションは使わない |
| `--json-schema` | ツールを使わない方法と範囲指定で、返答の形を決める |
| `--max-turns`、`--max-budget-usd` | 1ページのやり取りと金額の上限。時間の上限はCodexと同じ300秒 |
| `--no-session-persistence` | 会話の記録を残さない |

- `--bare` は使わない。Consoleのログインを読まず、環境変数のキーが要るため。
- 起動した直後の知らせ（`init`）にあるツールが、渡したものと1つでも違えば、その場で止める。
- 本物のClaude Codeを、手元の模擬の接続先につないで確かめた（課金なし）。フォルダーと利用者の場所に、印を付けるhooks、MCPサーバー、`CLAUDE.md`、別のキーを置いても、どれも使われず、AIに見えるツールはアプリのものだけだった。画像、ツール、返答の形、2つの上限、残高不足、ログイン切れ、混雑の知らせも、同じ方法で確かめた。
- `finish_page` の後、費用の知らせを20秒まで待つ。届かなければ、紙面だけを使い、費用は確かめられなかったと表示する。
- npm版の入口（`claude.cmd`）は、引用符を含む引数を正しく渡せない。中にある `claude.exe` を直接使う。

## 6. モデルと費用

モデルは **Claude Sonnet 5.6**（`claude-sonnet-5-6`）、考える量は `low`。値は `claude.py` の `MODEL`、`EFFORT`、`BUDGET_USD`、`TURNS` だけに書きます。

| モデル（[一覧](https://platform.claude.com/docs/en/about-claude/models/overview)、[料金](https://platform.claude.com/docs/en/about-claude/pricing)） | 入力 / 出力（100万トークン） | 判断 |
|---|---|---|
| Claude Opus 5.6 | 4ドル / 20ドル | 品質は期待できるが、2倍かかる |
| **Claude Sonnet 5.6** | 2ドル / 10ドル | 公式の説明は「速さと賢さの最もよい組み合わせ」。文字数の計算とツールの使い分けが要るので、これを初期値にした |
| Claude Haiku 5.5 | 0.10ドルから / 0.50ドルから | 安いが、用途は分類や抽出などとされている |

- **1ページの費用の目安は、ツールで組み立てるページで0.05〜0.20ドル、範囲の修正で0.02〜0.05ドル。** 計算上の見込みで、実際の生成ではまだ測っていない。指示とツールの説明と資料の内容が1ページ約5千〜1万5千文字、やり取りが8〜20回、出力が3,000〜8,000トークンと置いた。
- 上限は1ページ0.50ドル。Claude Codeの見積もりで数え、返答が届いてから比べるので、最後の返答の分だけ超えることがある。中止や時間切れでも、それまでの分はかかる。
- 言葉の指示があるときは、先に設定の指示を読み分ける。この呼び出しの上限は0.10ドル（`SETTINGS_USD`）で、使った分を続く紙面の上限から引く。「デザインへの指示」もあるときは、後で行うデザインの分の0.10ドルも、先に引いておく。全ページの修正では、ページ数で分けて引く。合わせて1ページ0.50ドルの上限は変わらない。
- 画面に出す費用は、Claude Codeが返す見積もり（`total_cost_usd`）。実際の請求とは違うことがある。

## 7. 画面

![生成に使うAIと、Claudeの接続](images/ai-connect-claude.png)

生成が終わると、費用の目安が出ます。

![費用の目安](images/ai-claude-cost.png)

画像は、どちらも模擬の状態です。1枚目の上の赤い知らせは、ログインする前に生成を押したときのものです。

## 8. まだ確かめていないこと

- 本物のConsoleのログイン（ブラウザーでの流れ、取り消し、会社のSSO、どちらの方式で保存されるか）
- 実際の生成での、紙面の品質、時間、費用
- 普段の環境での `claude auth login` による、ほかのログインへの影響。文書に、キーを作らないログインは「このPCに保存されたclaude.aiのログインからログアウトする」とある。保存先が分かれているので普段のログインには届かないはずだが、ログインそのものでは確かめていない
- npm版、macOS、Linux
