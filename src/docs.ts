export function renderDocsHtml(): string {
  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>hourei.2-38.com — 日本の法令 API ＆ MCP サーバー</title>
  <meta name="description" content="e-Gov 法令API v2 を AI 向け Markdown / JSON と読み取り専用 Streamable HTTP MCP サーバーとして配信するエッジ API。" />
  <style>
    :root {
      color-scheme: light dark;
      --bg: #fafafa;
      --fg: #18181b;
      --muted: #52525b;
      --card: #ffffff;
      --border: #e4e4e7;
      --code-bg: #f4f4f5;
      --accent: #2563eb;
      --badge-bg: #eff6ff;
      --badge-fg: #1d4ed8;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #09090b;
        --fg: #f4f4f5;
        --muted: #a1a1aa;
        --card: #18181b;
        --border: #27272a;
        --code-bg: #111114;
        --accent: #60a5fa;
        --badge-bg: #172554;
        --badge-fg: #93c5fd;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 2.5rem 1.25rem 4rem;
      background: var(--bg);
      color: var(--fg);
      font-family: -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Segoe UI", sans-serif;
      line-height: 1.7;
    }
    main {
      max-width: 820px;
      margin: 0 auto;
    }
    header {
      margin-bottom: 2.25rem;
      border-bottom: 1px solid var(--border);
      padding-bottom: 1.5rem;
    }
    h1 {
      margin: 0 0 0.5rem;
      font-size: 1.85rem;
      letter-spacing: -0.02em;
    }
    .lead {
      margin: 0;
      color: var(--muted);
      font-size: 0.98rem;
    }
    .badges {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-top: 1rem;
    }
    .badge {
      display: inline-block;
      padding: 0.2rem 0.65rem;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 600;
      background: var(--badge-bg);
      color: var(--badge-fg);
    }
    section {
      margin-top: 2rem;
    }
    h2 {
      font-size: 1.2rem;
      margin: 0 0 0.75rem;
      padding-bottom: 0.35rem;
      border-bottom: 1px solid var(--border);
    }
    h3 {
      font-size: 0.95rem;
      margin: 1.1rem 0 0.4rem;
      color: var(--muted);
    }
    pre {
      margin: 0.4rem 0 1rem;
      padding: 0.9rem 1rem;
      background: var(--code-bg);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow-x: auto;
      font-size: 0.86rem;
      line-height: 1.55;
    }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.88em;
    }
    p code, li code, td code {
      background: var(--code-bg);
      padding: 0.1rem 0.35rem;
      border-radius: 4px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 0.75rem 0 1rem;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow: hidden;
      font-size: 0.9rem;
    }
    th, td {
      text-align: left;
      padding: 0.6rem 0.8rem;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    th {
      background: var(--code-bg);
      font-weight: 600;
    }
    tr:last-child td { border-bottom: none; }
    a {
      color: var(--accent);
      text-decoration: none;
    }
    a:hover { text-decoration: underline; }
    footer {
      margin-top: 3rem;
      padding-top: 1.25rem;
      border-top: 1px solid var(--border);
      font-size: 0.85rem;
      color: var(--muted);
    }
  </style>
</head>
<body>
  <main>
    <header>
      <h1>hourei.2-38.com</h1>
      <p class="lead">e-Gov 法令API v2 を AI 向け Markdown / JSON と読み取り専用 Streamable HTTP MCP サーバーとして配信します。</p>
      <div class="badges">
        <span class="badge">Streamable HTTP MCP</span>
        <span class="badge">REST JSON / Markdown</span>
        <span class="badge">認証不要・読み取り専用</span>
        <span class="badge">Cloudflare Workers</span>
      </div>
    </header>

    <section>
      <h2>MCP サーバー接続</h2>
      <p>エンドポイント: <code>https://hourei.2-38.com/mcp</code>（認証不要・Stateless Streamable HTTP）</p>

      <h3>Claude Code</h3>
      <pre><code>claude mcp add --transport http hourei https://hourei.2-38.com/mcp</code></pre>

      <h3>Codex</h3>
      <pre><code>codex mcp add hourei --url https://hourei.2-38.com/mcp</code></pre>

      <h3>Gemini CLI</h3>
      <pre><code>gemini mcp add --transport http hourei https://hourei.2-38.com/mcp</code></pre>

      <h3>Orca</h3>
      <pre><code>orca bot tools add https://hourei.2-38.com/mcp</code></pre>

      <table>
        <thead>
          <tr><th>ツール名</th><th>説明</th></tr>
        </thead>
        <tbody>
          <tr><td><code>search_laws</code></td><td>法令名・略称で法令を検索（<code>query</code>, <code>law_type?</code>, <code>limit?</code>[既定8], <code>offset?</code>）</td></tr>
          <tr><td><code>search_law_text</code></td><td>条文全文のキーワード検索（<code>keyword</code>, <code>law_type?</code>, <code>limit?</code>[既定8], <code>offset?</code>）</td></tr>
          <tr><td><code>get_law_toc</code></td><td>法令のコンパクト目次を取得（<code>law</code>, <code>query?</code>, <code>depth?</code>[auto/chapters/articles], <code>offset?</code>, <code>limit?</code>）。80条超の大規模法令は自動で章節構成のみ返却</td></tr>
          <tr><td><code>get_law_article</code></td><td>特定条文を Markdown で取得（<code>6</code>, <code>第6条の2</code>, <code>第六条の二</code>, <code>1-3</code>, <code>1,3,6_2</code> 等に対応）</td></tr>
          <tr><td><code>get_law_markdown</code></td><td>法令本文をページ分割 Markdown で取得（既定 30 条ずつ）</td></tr>
          <tr><td><code>get_law_revisions</code></td><td>法令の改正履歴一覧を取得（<code>law</code>, <code>limit?</code>[既定10]）</td></tr>
        </tbody>
      </table>
    </section>

    <section>
      <h2>REST API エンドポイント</h2>
      <p><code>:id</code> には法令ID（例: <code>323AC0000000138</code>）、法令番号、または法令名・略称（例: <code>旅館業法</code>, <code>個人情報保護法</code>）をそのまま指定できます。<code>.md</code> 拡張子または <code>Accept: text/markdown</code> で Markdown を返します。</p>
      <table>
        <thead>
          <tr><th>メソッド・パス</th><th>用途</th></tr>
        </thead>
        <tbody>
          <tr><td><code>GET /v1/laws</code></td><td>法令検索（<code>?q=&amp;type=&amp;category=&amp;limit=20&amp;offset=0</code>）</td></tr>
          <tr><td><code>GET /v1/keyword</code></td><td>条文全文キーワード検索（<code>?q=&amp;type=&amp;limit=20&amp;offset=0</code>）</td></tr>
          <tr><td><code>GET /v1/laws/:id</code></td><td>法令メタデータ・目次・条文 JSON（<code>:id.md</code> で Markdown、<code>?offset=&amp;limit=</code> 対応）</td></tr>
          <tr><td><code>GET /v1/laws/:id/toc</code></td><td>コンパクトな目次 JSON（<code>?format=md</code> で Markdown、<code>?query=&amp;depth=&amp;offset=&amp;limit=</code> 対応）</td></tr>
          <tr><td><code>GET /v1/laws/:id/articles/:selector</code></td><td>特定条文の抽出（<code>:selector.md</code> で Markdown）</td></tr>
          <tr><td><code>GET /v1/laws/:id/revisions</code></td><td>改正履歴 JSON（<code>?limit=</code> 対応）</td></tr>
          <tr><td><code>GET /health</code></td><td>ヘルスチェック JSON</td></tr>
        </tbody>
      </table>

      <h3>curl 使用例</h3>
      <pre><code># 法令名検索
curl -s "https://hourei.2-38.com/v1/laws?q=%E6%97%85%E9%A4%A8%E6%A5%AD%E6%B3%95"

# 条文全文キーワード検索
curl -s "https://hourei.2-38.com/v1/keyword?q=%E5%AE%BF%E6%B3%8A%E8%80%85%E5%90%8D%E7%B0%BF&amp;limit=5"

# 目次を取得（法令名そのまま指定可）
curl -s "https://hourei.2-38.com/v1/laws/%E6%97%85%E9%A4%A8%E6%A5%AD%E6%B3%95/toc"

# 特定条文を Markdown で取得
curl -s "https://hourei.2-38.com/v1/laws/323AC0000000138/articles/6.md"
curl -s "https://hourei.2-38.com/v1/laws/%E6%97%85%E9%A4%A8%E6%A5%AD%E6%B3%95/articles/1-3.md"

# 法令全文を Markdown で取得（先頭 20 条）
curl -s "https://hourei.2-38.com/v1/laws/323AC0000000138.md?offset=0&amp;limit=20"

# 改正履歴を取得
curl -s "https://hourei.2-38.com/v1/laws/323AC0000000138/revisions?limit=5"</code></pre>
    </section>

    <footer>
      <p>出典: デジタル庁 <a href="https://laws.e-gov.go.jp/" target="_blank" rel="noopener noreferrer">e-Gov 法令検索</a>（e-Gov 法令API Version 2）のデータを加工して提供しています。ソースコード: <a href="https://github.com/kandotrun/hourei" target="_blank" rel="noopener noreferrer">kandotrun/hourei</a></p>
    </footer>
  </main>
</body>
</html>
`;
}

export function buildApiDirectoryJson() {
  return {
    service: "hourei.2-38.com",
    description:
      "Japanese Law REST API (JSON / Markdown) and read-only Streamable HTTP MCP server powered by e-Gov Law API v2.",
    upstream: "https://laws.e-gov.go.jp/api/2",
    mcp: {
      endpoint: "https://hourei.2-38.com/mcp",
      transport: "streamable-http",
      readOnly: true,
      tools: [
        "search_laws",
        "search_law_text",
        "get_law_toc",
        "get_law_article",
        "get_law_markdown",
        "get_law_revisions",
      ],
    },
    endpoints: {
      health: "GET /health",
      searchLaws: "GET /v1/laws?q={title}&type={law_type}&category={category_cd}&limit=20&offset=0",
      searchKeyword: "GET /v1/keyword?q={keyword}&type={law_type}&limit=20&offset=0",
      law: "GET /v1/laws/{id}[.md|.json]?offset=0&limit=30",
      toc: "GET /v1/laws/{id}/toc[?format=md&query={q}&depth=auto|chapters|articles&offset=0&limit=80]",
      articles: "GET /v1/laws/{id}/articles/{selector}[.md|.json]",
      revisions: "GET /v1/laws/{id}/revisions[?limit=20]",
      mcp: "POST /mcp",
    },
    source: "https://github.com/kandotrun/hourei",
  };
}
