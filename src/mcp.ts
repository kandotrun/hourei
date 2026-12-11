import { ApiError, type EgovClient, toLawSummary } from "./egov.ts";
import {
  extractLawMetadata,
  extractToc,
  findArticles,
  renderArticlesMarkdown,
  renderLawMarkdown,
} from "./parser.ts";

export const SUPPORTED_PROTOCOL_VERSIONS = ["2024-11-05", "2025-03-26", "2025-06-18"] as const;
export const DEFAULT_PROTOCOL_VERSION = "2025-03-26";
export const MCP_SERVER_NAME = "hourei.2-38.com";
export const MCP_SERVER_VERSION = "1.0.0";

const DEFAULT_MARKDOWN_LIMIT = 30;
const MAX_MARKDOWN_LIMIT = 100;
const MAX_MARKDOWN_CHARS = 40000;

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
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
}

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "search_laws",
    description:
      "Search Japanese laws by title or abbreviation via e-Gov Law API v2. Use this first to discover law_id and official titles.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Law title or abbreviation to search (e.g. '旅館業法', '個人情報保護法', '民法').",
        },
        law_type: {
          type: "string",
          enum: [
            "Constitution",
            "Act",
            "CabinetOrder",
            "ImperialOrder",
            "MinisterialOrdinance",
            "Rule",
            "Misc",
          ],
          description: "Optional filter by Japanese law type (e.g. 'Act', 'CabinetOrder').",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          default: 10,
          description: "Maximum number of results to return (default 10, max 50).",
        },
        offset: {
          type: "integer",
          minimum: 0,
          default: 0,
          description: "Pagination offset (default 0).",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
    annotations: { ...READ_ONLY_ANNOTATIONS },
  },
  {
    name: "search_law_text",
    description:
      "Full-text keyword search across Japanese statutes via e-Gov Law API v2. Returns matching laws and highlighted Markdown snippets.",
    inputSchema: {
      type: "object",
      properties: {
        keyword: {
          type: "string",
          description: "Keyword or phrase to search within statute text (e.g. '宿泊者名簿', '善管注意義務').",
        },
        law_type: {
          type: "string",
          enum: [
            "Constitution",
            "Act",
            "CabinetOrder",
            "ImperialOrder",
            "MinisterialOrdinance",
            "Rule",
            "Misc",
          ],
          description: "Optional filter by Japanese law type.",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 50,
          default: 10,
          description: "Maximum number of laws to return (default 10, max 50).",
        },
        offset: {
          type: "integer",
          minimum: 0,
          default: 0,
          description: "Pagination offset (default 0).",
        },
      },
      required: ["keyword"],
      additionalProperties: false,
    },
    annotations: { ...READ_ONLY_ANNOTATIONS },
  },
  {
    name: "get_law_toc",
    description:
      "Get compact metadata and table of contents (chapters, sections, article numbers and captions) for a Japanese law. Call this before fetching articles to locate exact article numbers without loading the full statute.",
    inputSchema: {
      type: "object",
      properties: {
        law: {
          type: "string",
          description:
            "Law identifier (law_id like '323AC0000000138', law_num, or Japanese law title like '旅館業法' or '個人情報保護法').",
        },
      },
      required: ["law"],
      additionalProperties: false,
    },
    annotations: { ...READ_ONLY_ANNOTATIONS },
  },
  {
    name: "get_law_article",
    description:
      "Fetch one or more specific articles of a Japanese law as clean Markdown. Supports flexible selectors such as '6', '第6条', '第六条', '6_2', '6-2', '第6条の2', ranges '1-5' / '1..5', or comma lists '1,3,6_2'.",
    inputSchema: {
      type: "object",
      properties: {
        law: {
          type: "string",
          description: "Law identifier (law_id, law_num, or Japanese law title like '旅館業法').",
        },
        article: {
          type: "string",
          description: "Article selector (e.g. '6', '6_2', '1-3', '第6条の2', '第六条の二', '1,3,6_2').",
        },
      },
      required: ["law", "article"],
      additionalProperties: false,
    },
    annotations: { ...READ_ONLY_ANNOTATIONS },
  },
  {
    name: "get_law_markdown",
    description:
      "Fetch a paginated slice of a Japanese law rendered as clean Markdown (defaults to first 30 articles with pagination metadata so large statutes never overflow context). Prefer get_law_toc + get_law_article for targeted lookup.",
    inputSchema: {
      type: "object",
      properties: {
        law: {
          type: "string",
          description: "Law identifier (law_id, law_num, or Japanese law title like '旅館業法').",
        },
        offset: {
          type: "integer",
          minimum: 0,
          default: 0,
          description: "Zero-based article index to start from (default 0).",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: MAX_MARKDOWN_LIMIT,
          default: DEFAULT_MARKDOWN_LIMIT,
          description: "Number of articles to include (default 30, max 100).",
        },
      },
      required: ["law"],
      additionalProperties: false,
    },
    annotations: { ...READ_ONLY_ANNOTATIONS },
  },
  {
    name: "get_law_revisions",
    description:
      "Get the amendment / revision history of a Japanese law including enforcement dates, amendment law numbers, and revision IDs.",
    inputSchema: {
      type: "object",
      properties: {
        law: {
          type: "string",
          description: "Law identifier (law_id, law_num, or Japanese law title like '旅館業法').",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 100,
          default: 20,
          description: "Maximum number of revisions to return (default 20, max 100).",
        },
      },
      required: ["law"],
      additionalProperties: false,
    },
    annotations: { ...READ_ONLY_ANNOTATIONS },
  },
];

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
        const limit = readOptionalInt(rawArgs, "limit", 10, 1, 50);
        const offset = readOptionalInt(rawArgs, "offset", 0, 0, 10000);
        const res = await client.searchLaws({ query, lawType, limit, offset });
        return {
          content: [{ type: "text", text: JSON.stringify(res, null, 2) }],
        };
      }

      case "search_law_text": {
        const keyword = readRequiredString(rawArgs, "keyword");
        const lawType = readOptionalString(rawArgs, "law_type");
        const limit = readOptionalInt(rawArgs, "limit", 10, 1, 50);
        const offset = readOptionalInt(rawArgs, "offset", 0, 0, 10000);
        const res = await client.searchKeyword({ keyword, lawType, limit, offset });
        return {
          content: [{ type: "text", text: JSON.stringify(res, null, 2) }],
        };
      }

      case "get_law_toc": {
        const lawInput = readRequiredString(rawArgs, "law");
        const resolved = await client.resolveLawId(lawInput);
        const data = await client.getLawData(resolved.lawId);
        const toc = extractToc(data);
        return {
          content: [{ type: "text", text: JSON.stringify(toc, null, 2) }],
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
        const limit = readOptionalInt(rawArgs, "limit", 20, 1, 100);
        const resolved = await client.resolveLawId(lawInput);
        const data = await client.getLawRevisions(resolved.lawId);
        const revisions = (data.revisions ?? []).slice(0, limit).map((rev) => ({
          lawRevisionId: rev.law_revision_id,
          title: rev.law_title,
          enforcementDate: rev.amendment_enforcement_date || null,
          promulgateDate: rev.amendment_promulgate_date || null,
          amendmentLawId: rev.amendment_law_id || null,
          amendmentLawNum: rev.amendment_law_num || null,
          amendmentLawTitle: rev.amendment_law_title || null,
          currentRevisionStatus: rev.current_revision_status || null,
          repealStatus: rev.repeal_status || null,
          updated: rev.updated || null,
        }));

        const latestRev = data.revisions?.[0];
        const summary = latestRev
          ? toLawSummary(data.law_info, latestRev)
          : {
              lawId: data.law_info.law_id,
              lawNum: data.law_info.law_num,
              lawType: data.law_info.law_type,
            };

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  law: summary,
                  totalRevisions: data.revisions?.length ?? 0,
                  returnedRevisions: revisions.length,
                  revisions,
                },
                null,
                2,
              ),
            },
          ],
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
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: MCP_SERVER_NAME,
            version: MCP_SERVER_VERSION,
          },
          instructions:
            "Read-only Japanese Law (e-Gov Law API v2) MCP server. Prefer search_laws -> get_law_toc -> get_law_article instead of loading entire large statutes.",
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
