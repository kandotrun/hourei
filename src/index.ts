import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { buildApiDirectoryJson, buildWellKnownMcpJson, renderDocsHtml } from "./docs.ts";
import { ApiError, EGOV_API_BASE, EgovClient, toLawSummary } from "./egov.ts";
import { handleMcpPost } from "./mcp.ts";
import { SKILL_CACHE_CONTROL, SKILL_MD } from "./skill.ts";
import {
  buildTocView,
  extractLawMetadata,
  extractToc,
  findArticles,
  parseLawStructure,
  renderArticlesMarkdown,
  renderLawMarkdown,
  renderTocMarkdown,
  renderTocViewMarkdown,
} from "./parser.ts";
import type { TocDepth } from "./types.ts";

function parseOptionalIntParam(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) {
    throw new ApiError({
      status: 400,
      code: "invalid_parameter",
      message: `Invalid integer query parameter value: "${raw}".`,
      retryable: false,
      hint: "Provide a valid non-negative integer.",
    });
  }
  return n;
}

function wantsMarkdown(acceptHeader: string | undefined, formatParam: string | undefined, suffix: "md" | "json" | null): boolean {
  if (suffix === "md") return true;
  if (suffix === "json") return false;
  if (formatParam && formatParam.toLowerCase() === "md") return true;
  if (formatParam && formatParam.toLowerCase() === "markdown") return true;
  if (formatParam && formatParam.toLowerCase() === "json") return false;
  if (acceptHeader && /\btext\/markdown\b/i.test(acceptHeader)) return true;
  return false;
}

function stripFormatSuffix(raw: string): { value: string; suffix: "md" | "json" | null } {
  if (/\.md$/i.test(raw)) {
    return { value: raw.slice(0, -3), suffix: "md" };
  }
  if (/\.json$/i.test(raw)) {
    return { value: raw.slice(0, -5), suffix: "json" };
  }
  return { value: raw, suffix: null };
}

function wantsJsonDirectory(acceptHeader: string | undefined): boolean {
  if (!acceptHeader) return false;
  const lower = acceptHeader.toLowerCase();
  if (!lower.includes("application/json")) return false;
  if (!lower.includes("text/html")) return true;
  return lower.indexOf("application/json") < lower.indexOf("text/html");
}

function applyCorsHeaders(headers: Headers): void {
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET, POST, HEAD, OPTIONS, DELETE");
  headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID",
  );
  headers.set("Access-Control-Expose-Headers", "Mcp-Session-Id, MCP-Protocol-Version");
  headers.set("Access-Control-Max-Age", "86400");
}

export function createApp(client: EgovClient = new EgovClient()): Hono {
  const app = new Hono();

  // Open CORS for REST + Streamable HTTP MCP
  app.use("*", async (c, next) => {
    if (c.req.method === "OPTIONS") {
      const res = new Response(null, { status: 204 });
      applyCorsHeaders(res.headers);
      return res;
    }
    await next();
    applyCorsHeaders(c.res.headers);
  });

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      const res = c.json(err.toJSON(), err.status as ContentfulStatusCode);
      applyCorsHeaders(res.headers);
      return res;
    }
    const message = err instanceof Error ? err.message : "Internal server error.";
    const res = c.json(
      {
        error: {
          code: "internal_error",
          message,
          retryable: false,
          hint: "Check your request parameters or try again later.",
        },
      },
      500,
    );
    applyCorsHeaders(res.headers);
    return res;
  });

  // Landing docs / API directory
  app.get("/", (c) => {
    if (wantsJsonDirectory(c.req.header("Accept"))) {
      return c.json(buildApiDirectoryJson());
    }
    return c.html(renderDocsHtml());
  });

  // Health check
  app.get("/health", (c) => {
    return c.json({
      ok: true,
      service: "hourei.2-38.com",
      upstream: EGOV_API_BASE,
    });
  });

  // HTTP Skill endpoint (same bytes as skills/hourei-mcp/SKILL.md and MCP skill://hourei-mcp/SKILL.md)
  const serveSkillMd = () =>
    new Response(SKILL_MD, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Cache-Control": SKILL_CACHE_CONTROL,
      },
    });

  app.get("/skill.md", serveSkillMd);
  app.get("/SKILL.md", serveSkillMd);

  // Well-known MCP discovery document
  app.get("/.well-known/mcp.json", () => {
    return new Response(JSON.stringify(buildWellKnownMcpJson(), null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": SKILL_CACHE_CONTROL,
      },
    });
  });

  // REST v1: Search laws by title / type / category
  app.get("/v1/laws", async (c) => {
    const query = c.req.query("q") ?? c.req.query("law_title");
    const lawType = c.req.query("type") ?? c.req.query("law_type");
    const categoryCd = c.req.query("category") ?? c.req.query("category_cd");
    const limit = parseOptionalIntParam(c.req.query("limit"));
    const offset = parseOptionalIntParam(c.req.query("offset"));

    const result = await client.searchLaws({
      query,
      lawType,
      categoryCd,
      limit,
      offset,
    });
    return c.json(result);
  });

  // REST v1: Full-text keyword search
  app.get("/v1/keyword", async (c) => {
    const keyword = c.req.query("q") ?? c.req.query("keyword") ?? "";
    const lawType = c.req.query("type") ?? c.req.query("law_type");
    const limit = parseOptionalIntParam(c.req.query("limit"));
    const offset = parseOptionalIntParam(c.req.query("offset"));

    const result = await client.searchKeyword({
      keyword,
      lawType,
      limit,
      offset,
    });
    return c.json(result);
  });

  // REST v1: Law TOC
  app.get("/v1/laws/:id/toc", async (c) => {
    const rawId = c.req.param("id");
    const query = c.req.query("query") ?? c.req.query("q");
    const rawDepth = c.req.query("depth");
    const offset = parseOptionalIntParam(c.req.query("offset"));
    const limit = parseOptionalIntParam(c.req.query("limit"));

    let depth: TocDepth | undefined;
    if (rawDepth !== undefined && rawDepth.trim() !== "") {
      const trimmed = rawDepth.trim();
      if (trimmed !== "auto" && trimmed !== "chapters" && trimmed !== "articles") {
        throw new ApiError({
          status: 400,
          code: "invalid_parameter",
          message: `Invalid depth query parameter value: "${rawDepth}".`,
          retryable: false,
          hint: 'Use depth="auto", "chapters", or "articles".',
        });
      }
      depth = trimmed;
    }

    const resolved = await client.resolveLawId(rawId);
    const data = await client.getLawData(resolved.lawId);
    const toc = extractToc(data);

    const hasTocFilters =
      (query !== undefined && query.trim() !== "") ||
      depth !== undefined ||
      offset !== undefined ||
      limit !== undefined;

    if (wantsMarkdown(c.req.header("Accept"), c.req.query("format"), null)) {
      const md = hasTocFilters
        ? renderTocViewMarkdown(buildTocView(toc, { query, depth, offset, limit }))
        : renderTocMarkdown(toc);
      return new Response(md, {
        status: 200,
        headers: { "Content-Type": "text/markdown; charset=utf-8" },
      });
    }

    if (!hasTocFilters) {
      return c.json(toc);
    }

    const view = buildTocView(toc, { query, depth, offset, limit });
    return c.json({
      law: view.law,
      totalArticles: view.totalArticles,
      mainArticles: view.mainArticles,
      supplArticles: view.supplArticles,
      mode: view.mode,
      query: view.query,
      matchedArticles: view.matchedArticles,
      offset: view.offset,
      limit: view.limit,
      nextOffset: view.nextOffset,
      headings: view.headings,
      sections: view.sections,
      articles: view.articles,
    });
  });

  // REST v1: Specific article(s)
  app.get("/v1/laws/:id/articles/:selector", async (c) => {
    const rawId = c.req.param("id");
    const rawSelector = c.req.param("selector");
    const { value: selector, suffix } = stripFormatSuffix(rawSelector);

    if (!selector.trim()) {
      throw new ApiError({
        status: 400,
        code: "invalid_selector",
        message: "Article selector is required.",
        retryable: false,
        hint: "Specify an article selector such as '6', '6_2', '第6条の2', '1-5', or '1,3,6_2'.",
      });
    }

    const resolved = await client.resolveLawId(rawId);
    const data = await client.getLawData(resolved.lawId);
    const law = extractLawMetadata(data);
    const articles = findArticles(data, selector);

    if (articles.length === 0) {
      throw new ApiError({
        status: 404,
        code: "article_not_found",
        message: `No article matched "${selector}" in ${law.title} (${law.lawId}).`,
        retryable: false,
        hint: `Inspect valid article numbers at /v1/laws/${encodeURIComponent(law.lawId)}/toc.`,
      });
    }

    if (wantsMarkdown(c.req.header("Accept"), c.req.query("format"), suffix)) {
      return new Response(renderArticlesMarkdown(law, articles, selector), {
        status: 200,
        headers: { "Content-Type": "text/markdown; charset=utf-8" },
      });
    }

    return c.json({
      law,
      selector,
      count: articles.length,
      articles,
    });
  });

  // REST v1: Law revision history
  app.get("/v1/laws/:id/revisions", async (c) => {
    const rawId = c.req.param("id");
    const limitParam = parseOptionalIntParam(c.req.query("limit"));
    const resolved = await client.resolveLawId(rawId);
    const data = await client.getLawRevisions(resolved.lawId);

    const allRevisions = data.revisions ?? [];
    const limit =
      limitParam !== undefined ? Math.max(1, Math.min(200, limitParam)) : allRevisions.length;

    const revisions = allRevisions.slice(0, limit).map((rev) => ({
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

    const latestRev = allRevisions[0];
    const law = latestRev
      ? toLawSummary(data.law_info, latestRev)
      : {
          lawId: data.law_info.law_id,
          lawNum: data.law_info.law_num,
          lawType: data.law_info.law_type,
        };

    return c.json({
      law,
      totalCount: allRevisions.length,
      count: revisions.length,
      revisions,
    });
  });

  // REST v1: Law full / paginated data (JSON or Markdown via .md or Accept: text/markdown)
  app.get("/v1/laws/:id", async (c) => {
    const rawId = c.req.param("id");
    const { value: idQuery, suffix } = stripFormatSuffix(rawId);
    const offset = parseOptionalIntParam(c.req.query("offset"));
    const limit = parseOptionalIntParam(c.req.query("limit"));

    const resolved = await client.resolveLawId(idQuery);
    const data = await client.getLawData(resolved.lawId);

    if (wantsMarkdown(c.req.header("Accept"), c.req.query("format"), suffix)) {
      const rendered = renderLawMarkdown(data, { offset, limit });
      return new Response(rendered.markdown, {
        status: 200,
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "X-Total-Articles": String(rendered.totalArticles),
          "X-Returned-Articles": String(rendered.returnedArticles),
          ...(rendered.nextOffset !== null
            ? { "X-Next-Offset": String(rendered.nextOffset) }
            : {}),
        },
      });
    }

    const parsed = parseLawStructure(data);
    const toc = extractToc(data);
    const start = Math.max(0, offset ?? 0);
    const slicedArticles =
      limit !== undefined && limit > 0
        ? parsed.articles.slice(start, start + limit)
        : parsed.articles.slice(start);
    const nextOffset =
      start + slicedArticles.length < parsed.articles.length
        ? start + slicedArticles.length
        : null;

    return c.json({
      law: parsed.law,
      toc: {
        totalArticles: toc.totalArticles,
        mainArticles: toc.mainArticles,
        supplArticles: toc.supplArticles,
        headings: toc.headings,
      },
      pagination: {
        totalArticles: parsed.articles.length,
        returnedArticles: slicedArticles.length,
        offset: start,
        limit: limit !== undefined && limit > 0 ? limit : null,
        nextOffset,
      },
      articles: slicedArticles,
    });
  });

  // Read-only Streamable HTTP MCP endpoint
  app.post("/mcp", async (c) => {
    const body = await c.req.text();
    const res = await handleMcpPost(client, body);
    applyCorsHeaders(res.headers);
    return res;
  });

  app.get("/mcp", (c) => {
    return c.json(
      {
        error: {
          code: "method_not_allowed",
          message:
            "This stateless Streamable HTTP MCP endpoint does not offer server-initiated SSE streams on GET. Send JSON-RPC 2.0 requests via POST /mcp.",
          retryable: false,
          hint: "POST JSON-RPC 2.0 payloads (initialize, tools/list, tools/call) to /mcp.",
        },
      },
      405,
      { Allow: "POST, OPTIONS, DELETE" },
    );
  });

  app.delete("/mcp", () => {
    return new Response(null, { status: 204 });
  });

  // Clean 404 fallback
  app.notFound((c) => {
    return c.json(
      {
        error: {
          code: "not_found",
          message: `Route not found: ${c.req.method} ${c.req.path}`,
          retryable: false,
          hint: "See GET / for available REST endpoints and POST /mcp for MCP.",
        },
      },
      404,
    );
  });

  return app;
}

const app = createApp();

export default app;
