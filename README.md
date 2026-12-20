# hourei (`hourei.2-38.com`)

デジタル庁 **e-Gov 法令API v2**（`https://laws.e-gov.go.jp/api/2/`）を、AI エージェントや開発者向けのクリーンな **Markdown / JSON REST API** および **読み取り専用 Streamable HTTP MCP サーバー** として配信する Cloudflare Workers アプリケーションです。

- 本番 URL: `https://hourei.2-38.com`
- MCP エンドポイント: `https://hourei.2-38.com/mcp`（認証不要・Stateless Streamable HTTP・Skills over MCP `SEP-2640` 対応）
- スキル定義: `https://hourei.2-38.com/skill.md`（MCP URI: `skill://hourei-mcp/SKILL.md`）
- MCP ディスカバリ: `https://hourei.2-38.com/.well-known/mcp.json`
- 特徴:
  - e-Gov 法令 JSON AST を読みやすい日本語 Markdown（章・節・条・項・号・イロハ・表・ルビ除去）へ変換
  - `law_id` / 法令番号だけでなく、`"旅館業法"`・`"個人情報保護法"` のような法令名・略称から自動解決
  - `6` / `第6条` / `第六条` / `6_2` / `6-2` / `第6条の2` / `1-5` / `1,3,6_2` / `附則第1条` など柔軟な条文指定
  - Cloudflare Workers Cache API によるエッジキャッシュ（検索 1 時間、法令本文・改正履歴 24 時間）

## MCP サーバーの設定

### Claude Code

```bash
claude mcp add --transport http hourei https://hourei.2-38.com/mcp
```

### Codex

```bash
codex mcp add hourei --url https://hourei.2-38.com/mcp
```

### Gemini CLI

```bash
gemini mcp add --transport http hourei https://hourei.2-38.com/mcp
```

### Orca

```bash
orca bot tools add https://hourei.2-38.com/mcp
```

### 提供ツール（全 6 種・すべて読み取り専用）

| ツール名 | 概要 |
| --- | --- |
| `search_laws` | 法令名・略称・法令種別で法令を検索（コンパクト Markdown、既定 8 件） |
| `search_law_text` | 法令本文の全文キーワード検索（抜粋付きコンパクト Markdown、既定 8 件） |
| `get_law_toc` | コンパクト目次を取得（`query` 絞込・`depth` 切替・ページング対応。80 条超は自動で章節構成のみ返却） |
| `get_law_article` | 指定した条文（単一・範囲・カンマ区切り）を Markdown で取得 |
| `get_law_markdown` | 法令本文をページ分割 Markdown で取得（既定 30 条ずつ） |
| `get_law_revisions` | 法令の改正履歴・施行日一覧を取得（コンパクト Markdown、既定 10 件） |

### Skills over MCP (`SEP-2640`) ＆ エージェント導入

本サーバーは公式 MCP 拡張 **`io.modelcontextprotocol/skills` (`SEP-2640`)** に対応しています。対応クライアントは `POST /mcp` 上の `skills/list`・`skills/get`・`resources/list`・`resources/read`（および `server/discover`）から `skill://hourei-mcp/SKILL.md` を直接取得できます。

- HTTP スキル定義: `https://hourei.2-38.com/skill.md`（`GET /SKILL.md` も同内容・[`skills/hourei-mcp/SKILL.md`](./skills/hourei-mcp/SKILL.md) と完全一致）
- MCP ディスカバリ: `https://hourei.2-38.com/.well-known/mcp.json`

#### Skills CLI でインストール

```bash
npx skills add kandotrun/hourei
```

#### AI エージェント向け導入プロンプト

以下をそのまま AI エージェント（Claude Code / Codex / Gemini CLI / Orca 等）に貼り付けて設定できます。

```text
日本の法令（e-Gov 法令API v2）を参照できるよう、hourei MCP サーバーとスキルを設定してください。

1. Streamable HTTP MCP サーバーを追加:
   - URL: https://hourei.2-38.com/mcp （認証不要・読み取り専用）
   - ディスカバリ: https://hourei.2-38.com/.well-known/mcp.json
2. 利用ガイド（Skill）を登録・参照:
   - Skills over MCP (SEP-2640): skill://hourei-mcp/SKILL.md
   - HTTP: https://hourei.2-38.com/skill.md
   - CLI: npx skills add kandotrun/hourei
3. 法令を参照するときは search_laws -> get_law_toc(law, query=...) -> get_law_article の順で必要条文だけを取得してください。
```

## REST API

| メソッド・パス | 説明 |
| --- | --- |
| `GET /` | 日本語ドキュメント HTML（`Accept: application/json` で API ディレクトリ JSON） |
| `GET /v1/laws` | 法令検索（`?q=&type=&category=&limit=20&offset=0`） |
| `GET /v1/keyword` | 条文全文キーワード検索（`?q=&type=&limit=20&offset=0`） |
| `GET /v1/laws/:id` | 法令メタデータ・目次・条文 JSON（`:id.md` または `Accept: text/markdown` で Markdown、`?offset=&limit=` 対応） |
| `GET /v1/laws/:id/toc` | コンパクトな目次 JSON（`?format=md` で Markdown、`?query=&depth=auto\|chapters\|articles&offset=&limit=` 対応） |
| `GET /v1/laws/:id/articles/:selector` | 特定条文の抽出 JSON（`:selector.md` または `Accept: text/markdown` で Markdown） |
| `GET /v1/laws/:id/revisions` | 改正履歴 JSON（`?limit=` 対応） |
| `GET /skill.md` | エージェント向けスキル定義 Markdown（`GET /SKILL.md` も同内容） |
| `GET /.well-known/mcp.json` | MCP サーバー・スキルディスカバリ JSON |
| `GET /health` | ヘルスチェック |
| `POST /mcp` | Streamable HTTP MCP (JSON-RPC 2.0・`SEP-2640` Skills 拡張対応) |

### `curl` 実行例

```bash
# 法令名検索
curl -s "https://hourei.2-38.com/v1/laws?q=%E6%97%85%E9%A4%A8%E6%A5%AD%E6%B3%95"

# 条文全文キーワード検索
curl -s "https://hourei.2-38.com/v1/keyword?q=%E5%AE%BF%E6%B3%8A%E8%80%85%E5%90%8D%E7%B0%BF&limit=5"

# 目次を取得（法令名・略称をそのまま指定可能）
curl -s "https://hourei.2-38.com/v1/laws/%E6%97%85%E9%A4%A8%E6%A5%AD%E6%B3%95/toc"

# 特定条文を Markdown で取得
curl -s "https://hourei.2-38.com/v1/laws/323AC0000000138/articles/6.md"
curl -s "https://hourei.2-38.com/v1/laws/%E6%97%85%E9%A4%A8%E6%A5%AD%E6%B3%95/articles/1-3.md"

# 法令全文を Markdown で取得（ページ分割）
curl -s "https://hourei.2-38.com/v1/laws/323AC0000000138.md?offset=0&limit=20"

# 改正履歴を取得
curl -s "https://hourei.2-38.com/v1/laws/323AC0000000138/revisions?limit=5"
```

## ローカル開発・テスト

```bash
npm ci
npm run typecheck
npm test
npm run dev
```

## Feedback / 要望・不具合報告

不具合報告や機能要望は、人間・AI エージェントのどちらからでも統一窓口へ送れます（個人情報や API キーなどの秘密情報は含めないでください）。

- 仕様・Web 案内: https://kan.2-38.com/feedback
- AI エージェント向けスキル: https://kan.2-38.com/SKILL.md
- 公開 MCP: `https://kan.2-38.com/mcp`（`get_feedback_challenge` → `submit_feedback`、`project: "kandotrun/hourei"`）

## 出典・ライセンス

本サービスはデジタル庁「[e-Gov 法令検索](https://laws.e-gov.go.jp/)」（e-Gov 法令API Version 2）のデータを加工して提供しています。法令データの内容はデジタル庁の利用規約に従います。
