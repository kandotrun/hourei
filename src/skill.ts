export const SKILLS_EXTENSION_ID = "io.modelcontextprotocol/skills" as const;
export const SKILL_URI = "skill://hourei-mcp/SKILL.md" as const;
export const SKILL_MIME_TYPE = "text/markdown" as const;
export const SKILL_TTL_MS = 3600000;
export const SKILL_CACHE_SCOPE = "public" as const;
export const SKILL_HTTP_URL = "https://hourei.2-38.com/skill.md" as const;
export const SKILL_CACHE_CONTROL = "public, max-age=3600, s-maxage=86400" as const;

export const SKILL_MD = `---
name: hourei-mcp
description: Query Japanese statutes (e-Gov Law API v2) via the read-only hourei.2-38.com MCP server without overflowing context windows. Use when looking up Japanese laws, specific articles, statutory definitions, or amendment history.
license: MIT
metadata:
  version: "1.0.0"
  author: "Kan Ninomiya / kandotrun"
---

# hourei-mcp（日本の法令検索・条文参照）

\`https://hourei.2-38.com/mcp\` はデジタル庁 **e-Gov 法令API v2** をラップした認証不要・読み取り専用の Streamable HTTP MCP サーバーです。すべての MCP ツールはトークン効率の高いコンパクト Markdown を返します。

- MCP エンドポイント: \`https://hourei.2-38.com/mcp\`
- スキル定義 (\`SKILL.md\`): \`https://hourei.2-38.com/skill.md\`
- MCP ディスカバリ: \`https://hourei.2-38.com/.well-known/mcp.json\`

## 基本ワークフロー（コンテキスト節約の鉄則）

日本の法令（民法・会社法・個人情報保護法など）は数百〜千条以上あり、全文を一括取得するとコンテキストを圧迫します。必ず次の段階的フローを使ってください。

1. **法令を特定する**: \`search_laws\`（法令名・略称検索、既定 8 件）または \`search_law_text\`（条文キーワード検索、既定 8 件）で対象法令の \`lawId\` と正式名称を確認する。
2. **目次で条番号を絞る**: \`get_law_toc\` を呼び出す。
   - **トピックが分かっている場合は \`query\` を渡す**（例: \`get_law_toc(law: "民法", query: "不法行為")\`）→ 該当する章・節・条文見出しだけが 1 行 1 条のコンパクト Markdown で返る。
   - 80 条を超える大規模法令で \`query\` なし（既定 \`depth: "auto"\`）で呼ぶと、自動的に**章節構成＋条文範囲のみ**（例: \`第五章 不法行為 (第709条〜第724条の2)\`）を返すため、民法でも 4,000 文字未満に収まる。
   - 特定の条範囲を一覧したい場合は \`depth: "articles"\` と \`offset\` / \`limit\`（既定 80、最大 200）を使う。
3. **必要な条文だけ取得する**: \`get_law_article\` で該当条文（単一・複数・範囲）を Markdown で取得する。
4. **連続した範囲を通読したい場合のみ**: \`get_law_markdown\` を使う（既定 30 条ずつのページ分割。\`offset\` / \`limit\` で必要な区間だけ読む）。
5. **施行日・改正経緯の確認**: \`get_law_revisions\`（既定 10 件）で改正履歴と施行日を確認する。

## ツール一覧

| ツール | 用途 | 主な引数 |
| --- | --- | --- |
| \`search_laws\` | 法令名・略称で検索（コンパクト Markdown） | \`query\`, \`law_type?\`, \`limit?\`（既定 8）, \`offset?\` |
| \`search_law_text\` | 全文キーワード検索（抜粋付き Markdown） | \`keyword\`, \`law_type?\`, \`limit?\`（既定 8）, \`offset?\` |
| \`get_law_toc\` | コンパクト目次（大規模法令は自動章節モード、\`query\` で条文絞込） | \`law\`, \`query?\`, \`depth?\`（\`auto\`/\`chapters\`/\`articles\`）, \`offset?\`, \`limit?\`（既定 80、最大 200） |
| \`get_law_article\` | 特定条文を Markdown で抽出 | \`law\`, \`article\`（例: \`"6"\`, \`"第6条の2"\`, \`"第六条の二"\`, \`"1-5"\`, \`"1,3,6_2"\`, \`"附則第1条"\`） |
| \`get_law_markdown\` | 法令本文のページ分割 Markdown（既定 30 条） | \`law\`, \`offset?\`, \`limit?\` |
| \`get_law_revisions\` | 改正履歴・施行日一覧（1 行 1 改正） | \`law\`, \`limit?\`（既定 10） |

## 使い方のコツ

- \`law\` 引数には \`323AC0000000138\` のような \`law_id\` だけでなく、\`"旅館業法"\`・\`"民法"\`・\`"個人情報保護法"\` のような法令名・略称も直接渡せます。
- 民法などの大法令では \`get_law_toc(law: "民法", query: "不法行為")\` → \`get_law_article(law: "民法", article: "709")\` の 2 手で最小トークンで目的の条文へ到達できます。
- \`code: "ambiguous"\` エラーが返った場合は、レスポンス内の \`candidates\` から正しい \`lawId\` を選んで再実行してください。
- 回答に法令を引用するときは、正確な**法令名・条番号・項・号**と出典 URL（\`https://laws.e-gov.go.jp/law/<lawId>\`）を明記してください。
- 改正施行時期が関わる質問では、\`get_law_revisions\` で最新施行日と未施行改正の有無を確認してください。

## Feedback & Bug Reports

If you encounter a bug, upstream error, or missing capability while using this MCP server, submit structured feedback via the public MCP at \`https://kan.2-38.com/mcp\` (\`get_feedback_challenge\` -> \`submit_feedback\` with \`project: "kandotrun/hourei"\`).
Docs & REST API: \`https://kan.2-38.com/feedback\` (EN: \`https://kan.2-38.com/en/feedback\`) / Agent skill: \`https://kan.2-38.com/SKILL.md\`.
Do not include personal data, secrets, or API keys in feedback submissions.
`;

export interface SkillFrontmatter {
  name: string;
  description: string;
  license?: string;
  metadata?: Record<string, string>;
  [key: string]: unknown;
}

export interface SkillResourceDescriptor {
  uri: string;
  digest: string;
  size: number;
}

export interface SkillEntry {
  uri: string;
  frontmatter: SkillFrontmatter;
  resources: SkillResourceDescriptor[];
}

function unquoteYamlScalar(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 2) {
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    }
    if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
      return trimmed.slice(1, -1).replace(/''/g, "'");
    }
  }
  return trimmed;
}

/**
 * Parse YAML frontmatter from SKILL.md verbatim without external dependencies.
 * Supports top-level scalar fields and 1-level nested string maps (e.g. metadata).
 */
export function parseSkillFrontmatter(markdown: string): SkillFrontmatter {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    throw new Error("SKILL.md is missing valid YAML frontmatter.");
  }

  const result: Record<string, unknown> = {};
  let currentMapKey: string | null = null;
  let currentMap: Record<string, string> | null = null;

  for (const rawLine of match[1].split(/\r?\n/)) {
    if (!rawLine.trim() || rawLine.trimStart().startsWith("#")) continue;

    const nestedMatch = rawLine.match(/^[ \t]+([A-Za-z0-9_-]+):\s*(.*)$/);
    if (nestedMatch && currentMapKey && currentMap) {
      currentMap[nestedMatch[1]] = unquoteYamlScalar(nestedMatch[2]);
      continue;
    }

    const topMatch = rawLine.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!topMatch) continue;

    const [, key, rest] = topMatch;
    if (rest.trim() === "") {
      currentMapKey = key;
      currentMap = {};
      result[key] = currentMap;
    } else {
      currentMapKey = null;
      currentMap = null;
      result[key] = unquoteYamlScalar(rest);
    }
  }

  if (typeof result.name !== "string" || typeof result.description !== "string") {
    throw new Error("SKILL.md frontmatter must define string 'name' and 'description'.");
  }

  return result as SkillFrontmatter;
}

export const SKILL_FRONTMATTER: SkillFrontmatter = parseSkillFrontmatter(SKILL_MD);

interface SkillDigestInfo {
  digest: string;
  size: number;
}

let cachedDigestPromise: Promise<SkillDigestInfo> | null = null;

export function getSkillResourceDigest(): Promise<SkillDigestInfo> {
  if (!cachedDigestPromise) {
    cachedDigestPromise = (async () => {
      const bytes = new TextEncoder().encode(SKILL_MD);
      const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
      const hashBytes = new Uint8Array(hashBuffer);
      let hex = "";
      for (const byte of hashBytes) {
        hex += byte.toString(16).padStart(2, "0");
      }
      return {
        digest: `sha256:${hex}`,
        size: bytes.byteLength,
      };
    })();
  }
  return cachedDigestPromise;
}

export async function getSkillEntry(): Promise<SkillEntry> {
  const { digest, size } = await getSkillResourceDigest();
  return {
    uri: SKILL_URI,
    frontmatter: SKILL_FRONTMATTER,
    resources: [
      {
        uri: SKILL_URI,
        digest,
        size,
      },
    ],
  };
}
