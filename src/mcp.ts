import {
  ApiError,
  type EgovClient,
  type SearchKeywordResult,
  type SearchLawsResult,
} from "./egov.ts";
import {
  buildTocView,
  extractLawMetadata,
  extractToc,
  findArticles,
  renderArticlesMarkdown,
  renderLawMarkdown,
  renderTocViewMarkdown,
  TOC_DEFAULT_LIMIT,
  TOC_MAX_LIMIT,
} from "./parser.ts";
import {
  getSkillEntry,
  SKILL_CACHE_SCOPE,
  SKILL_FRONTMATTER,
  SKILL_MD,
  SKILL_MIME_TYPE,
  SKILL_TTL_MS,
  SKILL_URI,
  SKILLS_EXTENSION_ID,
} from "./skill.ts";
import type { EgovLawRevisionsResponse, TocDepth } from "./types.ts";

export const SUPPORTED_PROTOCOL_VERSIONS = ["2024-11-05", "2025-03-26", "2025-06-18"] as const;
export const DEFAULT_PROTOCOL_VERSION = "2025-03-26";
export const MCP_SERVER_NAME = "hourei.2-38.com";
export const MCP_SERVER_VERSION = "1.0.0";

export const MCP_CAPABILITIES = {
  tools: {},
  resources: {},
  extensions: {
    [SKILLS_EXTENSION_ID]: {},
  },
} as const;

export const MCP_INSTRUCTIONS =
  "Read-only Japanese Law (e-Gov Law API v2) MCP server. See skill://hourei-mcp/SKILL.md for full workflow; use get_law_toc(query=...) before get_law_article.";

const DEFAULT_SEARCH_LIMIT = 8;
const MAX_SEARCH_LIMIT = 50;
const DEFAULT_REVISIONS_LIMIT = 10;
const MAX_REVISIONS_LIMIT = 100;
const DEFAULT_MARKDOWN_LIMIT = 30;
const MAX_MARKDOWN_LIMIT = 100;
const MAX_MARKDOWN_CHARS = 40000;
const MAX_SNIPPET_CHARS = 180;

interface JsonRpcRequest {
  jsonrpc: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: {
    readOnlyHint: boolean;
    openWorldHint: boolean;
  };
}

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  openWorldHint: true,
} as const;

const LAW_TYPE_ENUM = [
  "Constitution",
  "Act",
  "CabinetOrder",
  "ImperialOrder",
  "MinisterialOrdinance",
  "Rule",
  "Misc",
] as const;

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "search_laws",
    description: "Search Japanese laws by title/abbrev.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        law_type: { type: "string", enum: [...LAW_TYPE_ENUM] },
        limit: { type: "integer" },
        offset: { type: "integer" },
      },
      required: ["query"],
    },
    annotations: { ...READ_ONLY_ANNOTATIONS },
  },
  {
    name: "search_law_text",
    description: "Full-text keyword search in Japanese statutes.",
    inputSchema: {
      type: "object",
      properties: {
        keyword: { type: "string" },
        law_type: { type: "string" },
        limit: { type: "integer" },
        offset: { type: "integer" },
      },
      required: ["keyword"],
    },
    annotations: { ...READ_ONLY_ANNOTATIONS },
  },
  {
    name: "get_law_toc",
    description: "Get law TOC; pass query before get_law_article to find article numbers.",
    inputSchema: {
      type: "object",
      properties: {
        law: { type: "string", description: "law_id or title" },
        query: { type: "string", description: "Filter headings/captions" },
        depth: { type: "string", enum: ["auto", "chapters", "articles"] },
        offset: { type: "integer" },
        limit: { type: "integer" },
      },
      required: ["law"],
    },
    annotations: { ...READ_ONLY_ANNOTATIONS },
  },
  {
    name: "get_law_article",
    description: "Fetch article(s) as Markdown; call get_law_toc first.",
    inputSchema: {
      type: "object",
      properties: {
        law: { type: "string" },
        article: { type: "string", description: "6, 6_2, 第6条の2, 1-5, 1,3, 附則第1条" },
      },
      required: ["law", "article"],
    },
    annotations: { ...READ_ONLY_ANNOTATIONS },
  },
  {
    name: "get_law_markdown",
    description: "Paginated law Markdown (30/page). Prefer get_law_toc + get_law_article.",
    inputSchema: {
      type: "object",
      properties: {
        law: { type: "string" },
        offset: { type: "integer" },
        limit: { type: "integer" },
      },
      required: ["law"],
    },
    annotations: { ...READ_ONLY_ANNOTATIONS },
  },
  {
    name: "get_law_revisions",
    description: "Get law amendment history & enforcement dates.",
    inputSchema: {
      type: "object",
      properties: {
        law: { type: "string" },
        limit: { type: "integer" },
      },
      required: ["law"],
    },
    annotations: { ...READ_ONLY_ANNOTATIONS },
  },
];

function formatRepealTag(repealStatus: string | null | undefined): string {
  if (!repealStatus || repealStatus === "None") return "";
  return repealStatus === "Repeal" ? " [廃止]" : ` [${repealStatus}]`;
}

export function formatSearchLawsMarkdown(res: SearchLawsResult): string {
  if (res.laws.length === 0) {
    return "検索結果: 0件（該当する法令は見つかりませんでした）\n";
  }
  const start = res.offset + 1;
  const end = res.offset + res.laws.length;
  const lines: string[] = [`検索結果: 全${res.totalCount}件（${start}〜${end}件表示）`, ""];
  for (const law of res.laws) {
    const parts = [`${law.title} (\`${law.lawId}\`)`, law.lawType];
    if (law.enforcementDate) parts.push(`施行: ${law.enforcementDate}`);
    if (law.abbrev) parts.push(`略称: ${law.abbrev}`);
    lines.push(`- ${parts.join(" | ")}${formatRepealTag(law.repealStatus)}`);
  }
  if (res.nextOffset !== null) {
    lines.push("", `> 続きあり: offset=${res.nextOffset}`);
  }
  return lines.join("\n") + "\n";
}

function cleanSnippetText(raw: string, maxLen = MAX_SNIPPET_CHARS): string {
  // Snippets in SearchKeywordResult are already stripped and entity-decoded by stripHighlightHtml;
  // do not re-strip <...> or decoded angle-bracketed text (e.g. <条件>) will be dropped.
  const cleaned = raw
    .replace(/[\s\u3000]+/g, " ")
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  let cut = cleaned.slice(0, maxLen - 1).trimEnd();
  if (cut.endsWith("*") && !cut.endsWith("**")) {
    cut = cut.slice(0, -1).trimEnd();
  }
  const boldCount = (cut.match(/\*\*/g) ?? []).length;
  if (boldCount % 2 === 1) {
    cut += "**";
  }
  return `${cut}…`;
}

export function formatSearchLawTextMarkdown(res: SearchKeywordResult): string {
  if (res.items.length === 0) {
    return `全文検索「${res.keyword}」: 0件（該当なし）\n`;
  }
  const lines: string[] = [
    `全文検索「${res.keyword}」: 全${res.totalCount}件（${res.items.length}法令・${res.sentenceCount}箇所）`,
    "",
  ];
  for (const item of res.items) {
    const repeal = formatRepealTag(item.law.repealStatus);
    lines.push(`- **${item.law.title}** (\`${item.law.lawId}\`) | ${item.law.lawType}${repeal}`);
    for (const s of item.snippets) {
      const snippet = cleanSnippetText(s.markdown || s.text);
      if (!snippet) continue;
      const posPrefix = /suppl/i.test(s.position) ? "[附則] " : "";
      lines.push(`  - ${posPrefix}${snippet}`);
    }
  }
  if (res.nextOffset !== null) {
    lines.push("", `> 続きあり: offset=${res.nextOffset}`);
  }
  return lines.join("\n") + "\n";
}

export function formatRevisionsMarkdown(
  data: EgovLawRevisionsResponse,
  limit: number,
): string {
  const all = data.revisions ?? [];
  const sliced = all.slice(0, limit);
  const title = all[0]?.law_title || data.law_info.law_num || data.law_info.law_id;
  const lawId = data.law_info.law_id;

  const lines: string[] = [
    `# ${title} (\`${lawId}\`) 改正履歴（全${all.length}件中 ${sliced.length}件表示）`,
    "",
  ];

  if (sliced.length === 0) {
    lines.push("改正履歴は見つかりませんでした。");
    return lines.join("\n") + "\n";
  }

  for (const rev of sliced) {
    const parts = [`施行 ${rev.amendment_enforcement_date || "-"}`];
    if (rev.amendment_promulgate_date) parts.push(`公布 ${rev.amendment_promulgate_date}`);
    if (rev.amendment_law_num) parts.push(rev.amendment_law_num);
    parts.push(`\`${rev.law_revision_id}\``);

    let tag = "";
    if (rev.current_revision_status === "CurrentEnforced") tag += " [現行]";
    else if (rev.current_revision_status === "UnEnforced") tag += " [未施行]";
    tag += formatRepealTag(rev.repeal_status);

    lines.push(`- ${parts.join(" | ")}${tag}`);
  }

  if (all.length > sliced.length) {
    lines.push("", `> 他 ${all.length - sliced.length} 件（limit で調整可）`);
  }
  return lines.join("\n") + "\n";
}

function readOptionalTocDepth(args: Record<string, unknown>, key: string): TocDepth | undefined {
  const val = readOptionalString(args, key);
  if (val === undefined) return undefined;
  if (val === "auto" || val === "chapters" || val === "articles") {
    return val;
  }
  throw new ApiError({
    status: 400,
    code: "invalid_arguments",
    message: `Argument "${key}" must be one of "auto", "chapters", or "articles".`,
    retryable: false,
    hint: `Pass depth="auto", "chapters", or "articles", or omit it.`,
  });
}

function readRequiredString(args: Record<string, unknown>, key: string): string {
  const val = args[key];
  if (typeof val !== "string" || !val.trim()) {
    throw new ApiError({
      status: 400,
      code: "invalid_arguments",
      message: `Argument "${key}" must be a non-empty string.`,
      retryable: false,
      hint: `Provide a valid non-empty string for "${key}".`,
    });
  }
  return val.trim();
}

function readOptionalString(args: Record<string, unknown>, key: string): string | undefined {
  const val = args[key];
  if (val === undefined || val === null || val === "") return undefined;
  if (typeof val !== "string") {
    throw new ApiError({
      status: 400,
      code: "invalid_arguments",
      message: `Argument "${key}" must be a string.`,
      retryable: false,
      hint: `Provide a string value for "${key}" or omit it.`,
    });
  }
  return val.trim() || undefined;
}

function readOptionalInt(
  args: Record<string, unknown>,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const val = args[key];
  if (val === undefined || val === null) return fallback;
  if (typeof val !== "number" || !Number.isFinite(val)) {
    throw new ApiError({
      status: 400,
      code: "invalid_arguments",
      message: `Argument "${key}" must be an integer.`,
      retryable: false,
      hint: `Provide an integer between ${min} and ${max} for "${key}".`,
    });
  }
  const n = Math.trunc(val);
  return Math.max(min, Math.min(max, n));
}

async function executeTool(
  client: EgovClient,
  name: string,
  rawArgs: Record<string, unknown>,
): Promise<{ content: Array<{ type: "text"; text: string }>; isError?: boolean }> {
  try {
    switch (name) {
      case "search_laws": {
        const query = readRequiredString(rawArgs, "query");
        const lawType = readOptionalString(rawArgs, "law_type");
        const limit = readOptionalInt(rawArgs, "limit", DEFAULT_SEARCH_LIMIT, 1, MAX_SEARCH_LIMIT);
        const offset = readOptionalInt(rawArgs, "offset", 0, 0, 10000);
        const res = await client.searchLaws({ query, lawType, limit, offset });
        return {
          content: [{ type: "text", text: formatSearchLawsMarkdown(res) }],
        };
      }

      case "search_law_text": {
        const keyword = readRequiredString(rawArgs, "keyword");
        const lawType = readOptionalString(rawArgs, "law_type");
        const limit = readOptionalInt(rawArgs, "limit", DEFAULT_SEARCH_LIMIT, 1, MAX_SEARCH_LIMIT);
        const offset = readOptionalInt(rawArgs, "offset", 0, 0, 10000);
        const res = await client.searchKeyword({ keyword, lawType, limit, offset });
        return {
          content: [{ type: "text", text: formatSearchLawTextMarkdown(res) }],
        };
      }

      case "get_law_toc": {
        const lawInput = readRequiredString(rawArgs, "law");
        const query = readOptionalString(rawArgs, "query");
        const depth = readOptionalTocDepth(rawArgs, "depth");
        const offset = readOptionalInt(rawArgs, "offset", 0, 0, 100000);
        const limit = readOptionalInt(rawArgs, "limit", TOC_DEFAULT_LIMIT, 1, TOC_MAX_LIMIT);
        const resolved = await client.resolveLawId(lawInput);
        const data = await client.getLawData(resolved.lawId);
        const toc = extractToc(data);
        const view = buildTocView(toc, { query, depth, offset, limit });
        return {
          content: [{ type: "text", text: renderTocViewMarkdown(view) }],
        };
      }

      case "get_law_article": {
        const lawInput = readRequiredString(rawArgs, "law");
        const articleSelector = readRequiredString(rawArgs, "article");
        const resolved = await client.resolveLawId(lawInput);
        const data = await client.getLawData(resolved.lawId);
        const lawMeta = extractLawMetadata(data);
        const matched = findArticles(data, articleSelector);

        if (matched.length === 0) {
          throw new ApiError({
            status: 404,
            code: "article_not_found",
            message: `No article matched selector "${articleSelector}" in ${lawMeta.title} (${lawMeta.lawId}).`,
            retryable: false,
            hint: "Call get_law_toc first to inspect valid article numbers (e.g. '1', '6_2', '附則第1条').",
          });
        }

        const markdown = renderArticlesMarkdown(lawMeta, matched, articleSelector);
        return {
          content: [{ type: "text", text: markdown }],
        };
      }

      case "get_law_markdown": {
        const lawInput = readRequiredString(rawArgs, "law");
        const offset = readOptionalInt(rawArgs, "offset", 0, 0, 100000);
        const limit = readOptionalInt(
          rawArgs,
          "limit",
          DEFAULT_MARKDOWN_LIMIT,
          1,
          MAX_MARKDOWN_LIMIT,
        );
        const resolved = await client.resolveLawId(lawInput);
        const data = await client.getLawData(resolved.lawId);
        const rendered = renderLawMarkdown(data, {
          offset,
          limit,
          maxChars: MAX_MARKDOWN_CHARS,
        });

        const metaFooter = JSON.stringify(
          {
            pagination: {
              totalArticles: rendered.totalArticles,
              returnedArticles: rendered.returnedArticles,
              offset: rendered.offset,
              limit: rendered.limit,
              nextOffset: rendered.nextOffset,
              truncated: rendered.truncated,
            },
          },
          null,
          2,
        );

        return {
          content: [
            {
              type: "text",
              text: `${rendered.markdown}\n---\n${metaFooter}`,
            },
          ],
        };
      }

      case "get_law_revisions": {
        const lawInput = readRequiredString(rawArgs, "law");
        const limit = readOptionalInt(
          rawArgs,
          "limit",
          DEFAULT_REVISIONS_LIMIT,
          1,
          MAX_REVISIONS_LIMIT,
        );
        const resolved = await client.resolveLawId(lawInput);
        const data = await client.getLawRevisions(resolved.lawId);
        return {
          content: [{ type: "text", text: formatRevisionsMarkdown(data, limit) }],
        };
      }

      default:
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  error: {
                    code: "unknown_tool",
                    message: `Unknown tool "${name}".`,
                    retryable: false,
                    hint: "Call tools/list to see available read-only Japanese law tools.",
                  },
                },
                null,
                2,
              ),
            },
          ],
          isError: true,
        };
    }
  } catch (err) {
    if (err instanceof ApiError) {
      return {
        content: [{ type: "text", text: JSON.stringify(err.toJSON(), null, 2) }],
        isError: true,
      };
    }
    const message = err instanceof Error ? err.message : "Unexpected error occurred.";
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              error: {
                code: "internal_error",
                message,
                retryable: false,
                hint: "Check tool parameters and try again.",
              },
            },
            null,
            2,
          ),
        },
      ],
      isError: true,
    };
  }
}

function negotiateProtocolVersion(requested: unknown): string {
  if (
    typeof requested === "string" &&
    (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
  ) {
    return requested;
  }
  return DEFAULT_PROTOCOL_VERSION;
}

async function handleSingleRpc(
  client: EgovClient,
  req: JsonRpcRequest,
): Promise<JsonRpcResponse | null> {
  if (req?.id != null && typeof req.id !== "string" && typeof req.id !== "number") {
    return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request: invalid id" } };
  }
  if (
    !req ||
    typeof req !== "object" ||
    req.jsonrpc !== "2.0" ||
    typeof req.method !== "string"
  ) {
    return {
      jsonrpc: "2.0",
      id: req && typeof req === "object" && "id" in req ? (req.id ?? null) : null,
      error: {
        code: -32600,
        message: "Invalid Request: expected JSON-RPC 2.0 object with string method.",
      },
    };
  }

  const isNotification = !("id" in req) || req.id === undefined;

  if (req.method === "notifications/initialized" || req.method === "notifications/cancelled") {
    return null;
  }

  if (isNotification) {
    return null;
  }

  const id = req.id ?? null;
  const params =
    req.params && typeof req.params === "object" && !Array.isArray(req.params) ? req.params : {};

  switch (req.method) {
    case "initialize": {
      const protocolVersion = negotiateProtocolVersion(params.protocolVersion);
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion,
          capabilities: MCP_CAPABILITIES,
          serverInfo: {
            name: MCP_SERVER_NAME,
            version: MCP_SERVER_VERSION,
          },
          instructions: MCP_INSTRUCTIONS,
        },
      };
    }

    case "server/discover": {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          supportedVersions: [...SUPPORTED_PROTOCOL_VERSIONS],
          capabilities: MCP_CAPABILITIES,
          instructions: MCP_INSTRUCTIONS,
          ttlMs: SKILL_TTL_MS,
          cacheScope: SKILL_CACHE_SCOPE,
        },
      };
    }

    case "ping": {
      return {
        jsonrpc: "2.0",
        id,
        result: {},
      };
    }

    case "skills/list": {
      const skill = await getSkillEntry();
      return {
        jsonrpc: "2.0",
        id,
        result: {
          resultType: "complete",
          skills: [skill],
          ttlMs: SKILL_TTL_MS,
          cacheScope: SKILL_CACHE_SCOPE,
        },
      };
    }

    case "skills/get": {
      const uri = typeof params.uri === "string" ? params.uri : undefined;
      if (uri === undefined) {
        return {
          jsonrpc: "2.0",
          id,
          error: {
            code: -32602,
            message: "Invalid params: 'uri' must be a string.",
          },
        };
      }
      if (uri !== SKILL_URI) {
        return {
          jsonrpc: "2.0",
          id,
          error: {
            code: -32002,
            message: `Skill not found: ${uri}`,
            data: { uri },
          },
        };
      }
      const skill = await getSkillEntry();
      return {
        jsonrpc: "2.0",
        id,
        result: {
          resultType: "complete",
          skill,
          ttlMs: SKILL_TTL_MS,
          cacheScope: SKILL_CACHE_SCOPE,
        },
      };
    }

    case "resources/list": {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          resources: [
            {
              uri: SKILL_URI,
              name: SKILL_FRONTMATTER.name,
              description: SKILL_FRONTMATTER.description,
              mimeType: SKILL_MIME_TYPE,
            },
          ],
          ttlMs: SKILL_TTL_MS,
          cacheScope: SKILL_CACHE_SCOPE,
        },
      };
    }

    case "resources/read": {
      const uri = typeof params.uri === "string" ? params.uri : undefined;
      if (uri === undefined) {
        return {
          jsonrpc: "2.0",
          id,
          error: {
            code: -32602,
            message: "Invalid params: 'uri' must be a string.",
          },
        };
      }
      if (uri !== SKILL_URI) {
        return {
          jsonrpc: "2.0",
          id,
          error: {
            code: -32002,
            message: `Resource not found: ${uri}`,
            data: { uri },
          },
        };
      }
      return {
        jsonrpc: "2.0",
        id,
        result: {
          contents: [
            {
              uri: SKILL_URI,
              mimeType: SKILL_MIME_TYPE,
              text: SKILL_MD,
            },
          ],
          ttlMs: SKILL_TTL_MS,
          cacheScope: SKILL_CACHE_SCOPE,
        },
      };
    }

    case "tools/list": {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          tools: MCP_TOOLS,
        },
      };
    }

    case "tools/call": {
      const toolName = typeof params.name === "string" ? params.name : "";
      const toolArgs =
        params.arguments &&
        typeof params.arguments === "object" &&
        !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {};

      if (!toolName) {
        return {
          jsonrpc: "2.0",
          id,
          error: {
            code: -32602,
            message: "Invalid params: 'name' must be a non-empty string.",
          },
        };
      }

      const toolResult = await executeTool(client, toolName, toolArgs);
      return {
        jsonrpc: "2.0",
        id,
        result: toolResult,
      };
    }

    default:
      return {
        jsonrpc: "2.0",
        id,
        error: {
          code: -32601,
          message: `Method not found: ${req.method}`,
        },
      };
  }
}

export async function handleMcpPost(client: EgovClient, rawBody: string): Promise<Response> {
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32700,
          message: "Parse error: request body must be valid JSON.",
        },
      }),
      {
        status: 400,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      },
    );
  }

  if (Array.isArray(payload)) {
    if (payload.length === 0) {
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32600, message: "Invalid Request: empty batch." },
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json; charset=utf-8" },
        },
      );
    }

    const responses = (
      await Promise.all(payload.map((item) => handleSingleRpc(client, item as JsonRpcRequest)))
    ).filter((r): r is JsonRpcResponse => r !== null);

    if (responses.length === 0) {
      return new Response(null, { status: 202 });
    }

    return new Response(JSON.stringify(responses), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  const single = await handleSingleRpc(client, payload as JsonRpcRequest);
  if (single === null) {
    return new Response(null, { status: 202 });
  }

  return new Response(JSON.stringify(single), {
    status: 200,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
