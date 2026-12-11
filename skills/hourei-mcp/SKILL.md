---
name: hourei-mcp
description: Query Japanese statutes (e-Gov Law API v2) via the read-only hourei.2-38.com MCP server without overflowing context windows. Use when looking up Japanese laws, specific articles, statutory definitions, or amendment history.
---

# hourei-mcp（日本の法令検索・条文参照）

`https://hourei.2-38.com/mcp` はデジタル庁 **e-Gov 法令API v2** をラップした認証不要・読み取り専用の Streamable HTTP MCP サーバーです。

## 基本ワークフロー（コンテキスト節約の鉄則）

日本の法令（民法・会社法・個人情報保護法など）は数百〜千条以上あり、全文を一括取得するとコンテキストを圧迫します。必ず次の段階的フローを使ってください。

1. **法令を特定する**: `search_laws`（法令名・略称検索）または `search_law_text`（条文キーワード検索）で対象法令の `lawId` と正式名称を確認する。
2. **目次で条番号を絞る**: `get_law_toc` を呼び出し、章・節・条見出し（caption）から必要な条番号を特定する。
3. **必要な条文だけ取得する**: `get_law_article` で該当条文（単一・複数・範囲）を Markdown で取得する。
4. **連続した範囲を通読したい場合のみ**: `get_law_markdown` を使う（既定 30 条ずつのページ分割。`offset` / `limit` で必要な区間だけ読む）。
5. **施行日・改正経緯の確認**: `get_law_revisions` で改正履歴と施行日を確認する。

## ツール一覧

| ツール | 用途 | 主な引数 |
| --- | --- | --- |
| `search_laws` | 法令名・略称で検索 | `query`, `law_type?`, `limit?`, `offset?` |
| `search_law_text` | 全文キーワード検索（ハイライト付き抜粋） | `keyword`, `law_type?`, `limit?`, `offset?` |
| `get_law_toc` | メタデータ＋章節・条見出し目次 | `law`（`law_id` / 法令番号 / 法令名・略称） |
| `get_law_article` | 特定条文を Markdown で抽出 | `law`, `article`（例: `"6"`, `"第6条の2"`, `"第六条の二"`, `"1-5"`, `"1,3,6_2"`, `"附則第1条"`） |
| `get_law_markdown` | 法令本文のページ分割 Markdown（既定 30 条） | `law`, `offset?`, `limit?` |
| `get_law_revisions` | 改正履歴・施行日一覧 | `law`, `limit?` |

## 使い方のコツ

- `law` 引数には `323AC0000000138` のような `law_id` だけでなく、`"旅館業法"` や `"個人情報保護法"` のような法令名・略称も直接渡せます。
- `code: "ambiguous"` エラーが返った場合は、レスポンス内の `candidates` から正しい `lawId` を選んで再実行してください。
- 回答に法令を引用するときは、正確な**法令名・条番号・項・号**と出典 URL（`https://laws.e-gov.go.jp/law/<lawId>`）を明記してください。
- 改正施行時期が関わる質問では、`get_law_revisions` で最新施行日と未施行改正の有無を確認してください。
