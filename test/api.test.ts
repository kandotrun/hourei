import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { EgovClient, stripHighlightHtml } from "../src/egov.ts";
import { formatSearchLawTextMarkdown } from "../src/mcp.ts";
import { createApp } from "../src/index.ts";
import { SKILL_FRONTMATTER, SKILL_MD } from "../src/skill.ts";
import {
  SAMPLE_ABBREV_SEARCH_RESPONSE,
  SAMPLE_AMBIGUOUS_SEARCH_RESPONSE,
  SAMPLE_KEYWORD_RESPONSE,
  SAMPLE_LARGE_CIVIL_CODE_DATA,
  SAMPLE_LAWS_SEARCH_RESPONSE,
  SAMPLE_REVISIONS_RESPONSE,
  SAMPLE_RYOKAN_LAW_DATA,
} from "./fixtures.ts";

function makeMockFetch() {
  return vi.fn(async (input: string | URL | Request): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const parsed = new URL(url);

    if (parsed.pathname === "/api/2/laws") {
      const title = parsed.searchParams.get("law_title") ?? "";
      if (title === "旅館業法" || title === "旅館") {
        return new Response(JSON.stringify(SAMPLE_LAWS_SEARCH_RESPONSE), { status: 200 });
      }
      if (title === "個人情報保護法") {
        return new Response(JSON.stringify(SAMPLE_ABBREV_SEARCH_RESPONSE), { status: 200 });
      }
      if (title === "福祉") {
        return new Response(JSON.stringify(SAMPLE_AMBIGUOUS_SEARCH_RESPONSE), { status: 200 });
      }
      if (title === "存在しない法律") {
        return new Response(
          JSON.stringify({ total_count: 0, count: 0, next_offset: null, laws: [] }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify(SAMPLE_LAWS_SEARCH_RESPONSE), { status: 200 });
    }

    if (parsed.pathname === "/api/2/keyword") {
      return new Response(JSON.stringify(SAMPLE_KEYWORD_RESPONSE), { status: 200 });
    }

    if (
      parsed.pathname === "/api/2/law_data/323AC0000000138" ||
      parsed.pathname === "/api/2/law_data/415AC0000000057"
    ) {
      return new Response(JSON.stringify(SAMPLE_RYOKAN_LAW_DATA), { status: 200 });
    }

    if (parsed.pathname === "/api/2/law_data/129AC0000000089") {
      return new Response(JSON.stringify(SAMPLE_LARGE_CIVIL_CODE_DATA), { status: 200 });
    }

    if (parsed.pathname === "/api/2/law_revisions/323AC0000000138") {
      return new Response(JSON.stringify(SAMPLE_REVISIONS_RESPONSE), { status: 200 });
    }

    if (parsed.pathname === "/api/2/law_data/500ERROR000000001") {
      return new Response(JSON.stringify({ code: "500000", message: "Upstream failure" }), {
        status: 500,
      });
    }

    return new Response(JSON.stringify({ code: "404004", message: "Not found" }), { status: 404 });
  });
}

function createTestApp() {
  const fetchFn = makeMockFetch();
  const client = new EgovClient({ fetchFn: fetchFn as unknown as typeof fetch, cache: null });
  return { app: createApp(client), fetchFn };
}

describe("REST API endpoints", () => {
  it("GET / returns Japanese HTML docs by default and JSON directory when Accept: application/json", async () => {
    const { app } = createTestApp();

    const htmlRes = await app.request("/");
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers.get("content-type")).toContain("text/html");
    const html = await htmlRes.text();
    expect(html).toContain("hourei.2-38.com");
    expect(html).toContain("orca bot tools add https://hourei.2-38.com/mcp");
    expect(html).toContain("claude mcp add --transport http hourei https://hourei.2-38.com/mcp");
    expect(html).toContain("SEP-2640");
    expect(html).toContain("io.modelcontextprotocol/skills");
    expect(html).toContain("/skill.md");
    expect(html).toContain("/.well-known/mcp.json");
    expect(html).toContain("npx skills add kandotrun/hourei");

    const jsonRes = await app.request("/", { headers: { Accept: "application/json" } });
    expect(jsonRes.status).toBe(200);
    const body = (await jsonRes.json()) as {
      service: string;
      mcp: { endpoint: string; extensions: string[] };
      endpoints: { skill: string; wellKnownMcp: string };
    };
    expect(body.service).toBe("hourei.2-38.com");
    expect(body.mcp.endpoint).toBe("https://hourei.2-38.com/mcp");
    expect(body.mcp.extensions).toContain("io.modelcontextprotocol/skills");
    expect(body.endpoints.skill).toBe("GET /skill.md");
    expect(body.endpoints.wellKnownMcp).toBe("GET /.well-known/mcp.json");
  });

  it("GET /skill.md and GET /SKILL.md return exact SKILL.md bytes with cache headers", async () => {
    const { app } = createTestApp();
    const diskSkillMd = readFileSync("skills/hourei-mcp/SKILL.md", "utf8");
    expect(SKILL_MD).toBe(diskSkillMd);

    for (const path of ["/skill.md", "/SKILL.md"]) {
      const res = await app.request(path);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
      expect(res.headers.get("cache-control")).toBe("public, max-age=3600, s-maxage=86400");
      expect(res.headers.get("access-control-allow-origin")).toBe("*");
      expect(await res.text()).toBe(diskSkillMd);
    }
  });

  it("GET /.well-known/mcp.json returns MCP & Skills discovery metadata", async () => {
    const { app } = createTestApp();
    const res = await app.request("/.well-known/mcp.json");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600, s-maxage=86400");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");

    const json = await res.json();
    expect(json).toEqual({
      name: "hourei-mcp",
      description: SKILL_FRONTMATTER.description,
      endpoint: "https://hourei.2-38.com/mcp",
      transport: "streamable-http",
      auth: "none",
      readOnly: true,
      extensions: ["io.modelcontextprotocol/skills"],
      skills: [
        {
          name: "hourei-mcp",
          uri: "skill://hourei-mcp/SKILL.md",
          url: "https://hourei.2-38.com/skill.md",
        },
      ],
      repository: "https://github.com/kandotrun/hourei",
      feedback: {
        url: "https://kan.2-38.com/feedback",
        skillUrl: "https://kan.2-38.com/SKILL.md",
        mcpEndpoint: "https://kan.2-38.com/mcp",
        project: "kandotrun/hourei",
      },
      tools: [
        "search_laws",
        "search_law_text",
        "get_law_toc",
        "get_law_article",
        "get_law_markdown",
        "get_law_revisions",
      ],
    });
  });

  it("GET /health returns ok status and open CORS headers", async () => {
    const { app } = createTestApp();
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(await res.json()).toEqual({
      ok: true,
      service: "hourei.2-38.com",
      upstream: "https://laws.e-gov.go.jp/api/2",
    });

    const preflight = await app.request("/v1/laws", { method: "OPTIONS" });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-methods")).toContain("DELETE");
  });

  it("GET /v1/laws searches laws and returns normalized summaries", async () => {
    const { app } = createTestApp();
    const res = await app.request("/v1/laws?q=%E6%97%85%E9%A4%A8%E6%A5%AD%E6%B3%95&type=Act&limit=10");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { totalCount: number; laws: Array<{ lawId: string; title: string }> };
    expect(body.totalCount).toBe(2);
    expect(body.laws[0].lawId).toBe("323AC0000000138");
    expect(body.laws[0].title).toBe("旅館業法");
  });

  it("GET /v1/keyword strips highlight HTML tags cleanly into text and markdown", async () => {
    const { app } = createTestApp();
    const res = await app.request("/v1/keyword?q=%E5%AE%BF%E6%B3%8A%E8%80%85%E5%90%8D%E7%B0%BF");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      items: Array<{ snippets: Array<{ text: string; markdown: string }> }>;
    };
    expect(body.items[0].snippets[0].text).toBe("営業者は、宿泊者名簿を備えなければならない。");
    expect(body.items[0].snippets[0].markdown).toBe("営業者は、**宿泊者名簿**を備えなければならない。");
  });

  it("GET /v1/keyword returns 400 structured error when q is missing", async () => {
    const { app } = createTestApp();
    const res = await app.request("/v1/keyword");
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string; retryable: boolean; hint: string } };
    expect(body.error.code).toBe("invalid_request");
    expect(body.error.retryable).toBe(false);
    expect(body.error.hint).toBeTruthy();
  });

  it("GET /v1/laws/:id supports JSON, .md suffix, Accept: text/markdown, and title/abbrev resolution", async () => {
    const { app } = createTestApp();

    // JSON by law_id with pagination
    const jsonRes = await app.request("/v1/laws/323AC0000000138?offset=0&limit=2");
    expect(jsonRes.status).toBe(200);
    const jsonBody = (await jsonRes.json()) as {
      law: { lawId: string };
      pagination: { returnedArticles: number; nextOffset: number };
      articles: Array<{ num: string }>;
    };
    expect(jsonBody.law.lawId).toBe("323AC0000000138");
    expect(jsonBody.pagination.returnedArticles).toBe(2);
    expect(jsonBody.pagination.nextOffset).toBe(2);
    expect(jsonBody.articles.map((a) => a.num)).toEqual(["1", "2"]);

    // Markdown by .md suffix + Japanese title resolution
    const mdRes = await app.request("/v1/laws/%E6%97%85%E9%A4%A8%E6%A5%AD%E6%B3%95.md");
    expect(mdRes.status).toBe(200);
    expect(mdRes.headers.get("content-type")).toContain("text/markdown");
    expect(await mdRes.text()).toContain("# 旅館業法");

    // Markdown via Accept header + abbrev resolution
    const acceptMdRes = await app.request("/v1/laws/%E5%80%8B%E4%BA%BA%E6%83%85%E5%A0%B1%E4%BF%9D%E8%AD%B7%E6%B3%95", {
      headers: { Accept: "text/markdown" },
    });
    expect(acceptMdRes.status).toBe(200);
    expect(acceptMdRes.headers.get("content-type")).toContain("text/markdown");
  });

  it("GET /v1/laws/:id/toc returns JSON and ?format=md Markdown", async () => {
    const { app } = createTestApp();
    const res = await app.request("/v1/laws/%E6%97%85%E9%A4%A8%E6%A5%AD%E6%B3%95/toc");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { law: { title: string }; mainArticles: number };
    expect(body.law.title).toBe("旅館業法");
    expect(body.mainArticles).toBe(6);

    const mdRes = await app.request("/v1/laws/323AC0000000138/toc?format=md");
    expect(mdRes.status).toBe(200);
    expect(mdRes.headers.get("content-type")).toContain("text/markdown");
    expect(await mdRes.text()).toContain("# 旅館業法（目次）");

    // Optional TOC filtering params on REST /v1/laws/:id/toc
    const filteredJsonRes = await app.request(
      "/v1/laws/129AC0000000089/toc?query=%E4%B8%8D%E6%B3%95%E8%A1%8C%E7%82%BA",
    );
    expect(filteredJsonRes.status).toBe(200);
    const filteredJson = (await filteredJsonRes.json()) as {
      mode: string;
      matchedArticles: number;
      articles: Array<{ num: string }>;
    };
    expect(filteredJson.mode).toBe("articles");
    expect(filteredJson.matchedArticles).toBe(5);
    expect(filteredJson.articles.map((a) => a.num)).toEqual(["709", "710", "715", "724", "724_2"]);

    const chaptersMdRes = await app.request("/v1/laws/129AC0000000089/toc?format=md&depth=chapters");
    expect(chaptersMdRes.status).toBe(200);
    const chaptersMd = await chaptersMdRes.text();
    expect(chaptersMd).toContain("第五章 不法行為 (第709条〜第724条の2)");

    const badDepthRes = await app.request("/v1/laws/129AC0000000089/toc?depth=bad");
    expect(badDepthRes.status).toBe(400);
  });

  it("GET /v1/laws/:id/articles/:selector returns JSON or Markdown and 404 when missing", async () => {
    const { app } = createTestApp();

    const jsonRes = await app.request("/v1/laws/323AC0000000138/articles/6_2");
    expect(jsonRes.status).toBe(200);
    const body = (await jsonRes.json()) as { count: number; articles: Array<{ num: string }> };
    expect(body.count).toBe(1);
    expect(body.articles[0].num).toBe("6_2");

    const mdRes = await app.request("/v1/laws/323AC0000000138/articles/6.md");
    expect(mdRes.status).toBe(200);
    expect(mdRes.headers.get("content-type")).toContain("text/markdown");
    expect(await mdRes.text()).toContain("### 第六条（宿泊者名簿）");

    const notFoundRes = await app.request("/v1/laws/323AC0000000138/articles/999");
    expect(notFoundRes.status).toBe(404);
    const errBody = (await notFoundRes.json()) as { error: { code: string } };
    expect(errBody.error.code).toBe("article_not_found");
  });

  it("GET /v1/laws/:id/revisions returns revision history", async () => {
    const { app } = createTestApp();
    const res = await app.request("/v1/laws/323AC0000000138/revisions?limit=1");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { totalCount: number; count: number; revisions: Array<{ enforcementDate: string }> };
    expect(body.totalCount).toBe(2);
    expect(body.count).toBe(1);
    expect(body.revisions[0].enforcementDate).toBe("2025-06-01");
  });

  it("returns structured errors on ambiguous title, not found, and upstream 5xx", async () => {
    const { app } = createTestApp();

    const ambigRes = await app.request("/v1/laws/%E7%A6%8F%E7%A5%89/toc");
    expect(ambigRes.status).toBe(400);
    const ambigBody = (await ambigRes.json()) as {
      error: { code: string; candidates: Array<{ lawId: string }> };
    };
    expect(ambigBody.error.code).toBe("ambiguous");
    expect(ambigBody.error.candidates.length).toBe(2);

    const notFoundLaw = await app.request("/v1/laws/%E5%AD%98%E5%9C%A8%E3%81%97%E3%81%AA%E3%81%84%E6%B3%95%E5%BE%8B/toc");
    expect(notFoundLaw.status).toBe(404);
    expect(((await notFoundLaw.json()) as { error: { code: string } }).error.code).toBe("not_found");

    const upstreamErr = await app.request("/v1/laws/500ERROR000000001/toc");
    expect(upstreamErr.status).toBe(502);
    expect(((await upstreamErr.json()) as { error: { code: string; retryable: boolean } }).error).toMatchObject({
      code: "upstream_error",
      retryable: true,
    });
  });

  it("uses cache when available and skips redundant upstream fetches", async () => {
    const store = new Map<string, Response>();
    const mockCache = {
      match: vi.fn(async (req: Request | string) => {
        const key = typeof req === "string" ? req : req.url;
        const found = store.get(key);
        return found ? found.clone() : undefined;
      }),
      put: vi.fn(async (req: Request | string, res: Response) => {
        const key = typeof req === "string" ? req : req.url;
        store.set(key, res.clone());
      }),
    };

    const fetchFn = makeMockFetch();
    const client = new EgovClient({
      fetchFn: fetchFn as unknown as typeof fetch,
      cache: mockCache,
    });
    const app = createApp(client);

    const r1 = await app.request("/v1/laws/323AC0000000138/toc");
    expect(r1.status).toBe(200);
    const r2 = await app.request("/v1/laws/323AC0000000138/toc");
    expect(r2.status).toBe(200);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(mockCache.put).toHaveBeenCalledTimes(1);
  });
});

describe("stripHighlightHtml", () => {
  it("decodes HTML entities in a single pass with numeric/apos refs and skips empty highlight spans", () => {
    const res = stripHighlightHtml(
      '例: &amp;lt;式&amp;gt; と <span class="hit">&#x3042;&#12356;&apos;</span> <span class="hit">&nbsp;</span>&#x20BB7;&#xD800;&#1114112; &constructor; &toString;',
    );
    expect(res.text).toBe("例: &lt;式&gt; と あい'  𠮷&#xD800;&#1114112; &constructor; &toString;");
    expect(res.markdown).toBe("例: &lt;式&gt; と **あい'**  𠮷&#xD800;&#1114112; &constructor; &toString;");
    expect(res.markdown).not.toContain("** **");
  });

  it("preserves decoded angle-bracketed text when formatting MCP search_law_text snippets", () => {
    const snippet = stripHighlightHtml('前&#60;条件&#62;後と<span class="hit">&lt;要件&gt;</span>');
    const md = formatSearchLawTextMarkdown({
      keyword: "要件",
      totalCount: 1,
      sentenceCount: 1,
      offset: 0,
      limit: 10,
      nextOffset: null,
      items: [
        {
          law: {
            lawId: "323AC0000000138",
            lawRevisionId: "323AC0000000138_20250601_504AC0000000068",
            lawNum: "昭和二十三年法律第百三十八号",
            title: "旅館業法",
            titleKana: null,
            abbrev: null,
            category: null,
            lawType: "Act",
            promulgationDate: "1948-07-12",
            enforcementDate: "2025-06-01",
            updated: "2025-06-01",
            repealStatus: "None",
            sourceUrl: "https://laws.e-gov.go.jp/law/323AC0000000138",
          },
          snippets: [
            {
              position: "main",
              text: snippet.text,
              markdown: snippet.markdown,
            },
          ],
        },
      ],
    });
    expect(md).toContain("前<条件>後と**<要件>**");
  });
});
