import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { EgovClient } from "../src/egov.ts";
import { createApp } from "../src/index.ts";
import { SKILL_FRONTMATTER, SKILL_MD, SKILL_URI, SKILLS_EXTENSION_ID } from "../src/skill.ts";
import {
  SAMPLE_AMBIGUOUS_SEARCH_RESPONSE,
  SAMPLE_KEYWORD_RESPONSE,
  SAMPLE_LARGE_CIVIL_CODE_DATA,
  SAMPLE_LAWS_SEARCH_RESPONSE,
  SAMPLE_LONG_SNIPPET_KEYWORD_RESPONSE,
  SAMPLE_MIXED_LAWS_SEARCH_RESPONSE,
  SAMPLE_REVISIONS_RESPONSE,
  SAMPLE_RYOKAN_LAW_DATA,
} from "./fixtures.ts";

function createMcpTestApp() {
  const fetchFn = vi.fn(async (input: string | URL | Request): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const parsed = new URL(url);

    if (parsed.pathname === "/api/2/laws") {
      const title = parsed.searchParams.get("law_title") ?? "";
      if (title === "福祉") {
        return new Response(JSON.stringify(SAMPLE_AMBIGUOUS_SEARCH_RESPONSE), { status: 200 });
      }
      if (title === "個人情報") {
        return new Response(JSON.stringify(SAMPLE_MIXED_LAWS_SEARCH_RESPONSE), { status: 200 });
      }
      if (title === "民法") {
        return new Response(
          JSON.stringify({
            total_count: 1,
            count: 1,
            next_offset: null,
            laws: [
              {
                law_info: SAMPLE_LARGE_CIVIL_CODE_DATA.law_info,
                revision_info: SAMPLE_LARGE_CIVIL_CODE_DATA.revision_info,
                current_revision_info: SAMPLE_LARGE_CIVIL_CODE_DATA.revision_info,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify(SAMPLE_LAWS_SEARCH_RESPONSE), { status: 200 });
    }
    if (parsed.pathname === "/api/2/keyword") {
      const kw = parsed.searchParams.get("keyword") ?? "";
      if (kw === "長文テスト") {
        return new Response(JSON.stringify(SAMPLE_LONG_SNIPPET_KEYWORD_RESPONSE), { status: 200 });
      }
      return new Response(JSON.stringify(SAMPLE_KEYWORD_RESPONSE), { status: 200 });
    }
    if (parsed.pathname === "/api/2/law_data/323AC0000000138") {
      return new Response(JSON.stringify(SAMPLE_RYOKAN_LAW_DATA), { status: 200 });
    }
    if (parsed.pathname === "/api/2/law_data/129AC0000000089") {
      return new Response(JSON.stringify(SAMPLE_LARGE_CIVIL_CODE_DATA), { status: 200 });
    }
    if (parsed.pathname === "/api/2/law_revisions/323AC0000000138") {
      return new Response(JSON.stringify(SAMPLE_REVISIONS_RESPONSE), { status: 200 });
    }
    return new Response(JSON.stringify({ code: "404004", message: "Not found" }), { status: 404 });
  });

  const client = new EgovClient({ fetchFn: fetchFn as unknown as typeof fetch, cache: null });
  return createApp(client);
}

async function rpc(app: ReturnType<typeof createApp>, payload: unknown) {
  return app.request("/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
}

describe("Streamable HTTP MCP server (/mcp)", () => {
  it("handles initialize, notifications/initialized, ping, GET 405, and DELETE 204", async () => {
    const app = createMcpTestApp();

    const initRes = await rpc(app, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
    });
    expect(initRes.status).toBe(200);
    const initJson = (await initRes.json()) as {
      result: {
        protocolVersion: string;
        serverInfo: { name: string };
        instructions: string;
        capabilities: {
          tools: Record<string, unknown>;
          resources: Record<string, unknown>;
          extensions: Record<string, Record<string, unknown>>;
        };
      };
    };
    expect(initJson.result.protocolVersion).toBe("2025-06-18");
    expect(initJson.result.serverInfo.name).toBe("hourei.2-38.com");
    expect(initJson.result.capabilities).toEqual({
      tools: {},
      resources: {},
      extensions: {
        [SKILLS_EXTENSION_ID]: {},
      },
    });
    expect(initJson.result.instructions).toContain(SKILL_URI);
    expect(initJson.result.instructions).toContain("get_law_toc");

    const discoverRes = await rpc(app, { jsonrpc: "2.0", id: 101, method: "server/discover" });
    expect(discoverRes.status).toBe(200);
    const discoverJson = (await discoverRes.json()) as {
      result: {
        supportedVersions: string[];
        capabilities: Record<string, unknown>;
        instructions: string;
        ttlMs: number;
        cacheScope: string;
      };
    };
    expect(discoverJson.result.supportedVersions).toContain("2025-06-18");
    expect(discoverJson.result.capabilities).toEqual(initJson.result.capabilities);
    expect(discoverJson.result.instructions).toBe(initJson.result.instructions);
    expect(discoverJson.result.ttlMs).toBe(3600000);
    expect(discoverJson.result.cacheScope).toBe("public");

    const notifRes = await rpc(app, {
      jsonrpc: "2.0",
      method: "notifications/initialized",
    });
    expect(notifRes.status).toBe(202);

    const pingRes = await rpc(app, { jsonrpc: "2.0", id: 2, method: "ping" });
    expect(pingRes.status).toBe(200);
    expect(await pingRes.json()).toEqual({ jsonrpc: "2.0", id: 2, result: {} });

    const getRes = await app.request("/mcp", { method: "GET" });
    expect(getRes.status).toBe(405);

    const delRes = await app.request("/mcp", { method: "DELETE" });
    expect(delRes.status).toBe(204);
  });

  it("lists all 6 read-only tools with annotations", async () => {
    const app = createMcpTestApp();
    const res = await rpc(app, { jsonrpc: "2.0", id: 3, method: "tools/list" });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      result: {
        tools: Array<{
          name: string;
          annotations: { readOnlyHint: boolean; openWorldHint: boolean };
        }>;
      };
    };

    const names = json.result.tools.map((t) => t.name);
    expect(names).toEqual([
      "search_laws",
      "search_law_text",
      "get_law_toc",
      "get_law_article",
      "get_law_markdown",
      "get_law_revisions",
    ]);
    for (const tool of json.result.tools) {
      expect(tool.annotations.readOnlyHint).toBe(true);
      expect(tool.annotations.openWorldHint).toBe(true);
    }

    // Schema token-efficiency budget: <= 2,200 chars
    expect(JSON.stringify(json.result.tools).length).toBeLessThanOrEqual(2200);
  });

  it("executes all 6 tools cleanly via tools/call with compact Markdown and no structuredContent", async () => {
    const app = createMcpTestApp();

    // 1. search_laws (compact Markdown, omits titleKana/promulgationDate/sourceUrl, marks [廃止])
    const r1 = await rpc(app, {
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: { name: "search_laws", arguments: { query: "個人情報" } },
    });
    const b1 = (await r1.json()) as {
      result: { content: Array<{ text: string }>; structuredContent?: unknown; isError?: boolean };
    };
    expect(b1.result.isError).toBeUndefined();
    expect(b1.result.structuredContent).toBeUndefined();
    const t1 = b1.result.content[0].text;
    expect(t1).toContain("個人情報の保護に関する法律 (`415AC0000000057`) | Act | 施行: 2026-11-02 | 略称: 個人情報保護法");
    expect(t1).toContain("[廃止]");
    expect(t1).toContain("offset=8");
    expect(t1).not.toContain("titleKana");
    expect(t1).not.toContain("promulgationDate");
    expect(t1).not.toContain("https://laws.e-gov.go.jp/");

    // 2. search_law_text (compact Markdown, HTML stripped, whitespace collapsed, long snippet trimmed)
    const r2 = await rpc(app, {
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: { name: "search_law_text", arguments: { keyword: "長文テスト" } },
    });
    const b2 = (await r2.json()) as {
      result: { content: Array<{ text: string }>; structuredContent?: unknown };
    };
    expect(b2.result.structuredContent).toBeUndefined();
    const t2 = b2.result.content[0].text;
    expect(t2).toContain("**旅館業法** (`323AC0000000138`)");
    expect(t2).toContain("**宿泊者名簿**");
    expect(t2).toContain("[附則]");
    expect(t2).toContain("…");
    expect(t2).not.toContain("<span");
    expect(t2).not.toContain("titleKana");

    // 3. get_law_toc (small law -> compact 1-line-per-article Markdown)
    const r3 = await rpc(app, {
      jsonrpc: "2.0",
      id: 12,
      method: "tools/call",
      params: { name: "get_law_toc", arguments: { law: "旅館業法" } },
    });
    const b3 = (await r3.json()) as {
      result: { content: Array<{ text: string }>; structuredContent?: unknown };
    };
    expect(b3.result.structuredContent).toBeUndefined();
    const t3 = b3.result.content[0].text;
    expect(t3).toContain("# 旅館業法 (`323AC0000000138`) 目次");
    expect(t3).toContain("- 第6条（宿泊者名簿）");
    expect(t3).toContain("- 第6条の2（特例）");
    expect(t3).not.toContain('"articles":');

    // 4. get_law_article (concise Markdown)
    const r4 = await rpc(app, {
      jsonrpc: "2.0",
      id: 13,
      method: "tools/call",
      params: { name: "get_law_article", arguments: { law: "旅館業法", article: "第六条の二" } },
    });
    const b4 = (await r4.json()) as {
      result: { content: Array<{ text: string }>; structuredContent?: unknown };
    };
    expect(b4.result.structuredContent).toBeUndefined();
    expect(b4.result.content[0].text).toContain("### 第六条の二（特例）");
    expect(b4.result.content[0].text.length).toBeLessThan(600);

    // 5. get_law_markdown (with pagination metadata)
    const r5 = await rpc(app, {
      jsonrpc: "2.0",
      id: 14,
      method: "tools/call",
      params: { name: "get_law_markdown", arguments: { law: "323AC0000000138", offset: 0, limit: 2 } },
    });
    const b5 = (await r5.json()) as {
      result: { content: Array<{ text: string }>; structuredContent?: unknown };
    };
    expect(b5.result.structuredContent).toBeUndefined();
    expect(b5.result.content[0].text).toContain("# 旅館業法");
    expect(b5.result.content[0].text).toContain('"nextOffset": 2');

    // 6. get_law_revisions (compact 1-line-per-revision Markdown)
    const r6 = await rpc(app, {
      jsonrpc: "2.0",
      id: 15,
      method: "tools/call",
      params: { name: "get_law_revisions", arguments: { law: "旅館業法", limit: 5 } },
    });
    const b6 = (await r6.json()) as {
      result: { content: Array<{ text: string }>; structuredContent?: unknown };
    };
    expect(b6.result.structuredContent).toBeUndefined();
    const t6 = b6.result.content[0].text;
    expect(t6).toContain("- 施行 2025-06-01 | 公布 2022-06-17");
    expect(t6).toContain("`323AC0000000138_20250601_504AC0000000068`");
    expect(t6).toContain("[現行]");
    expect(t6).not.toContain('"revisions":');
  });

  it("handles large-law get_law_toc auto chapters mode, query filtering, and depth=articles pagination", async () => {
    const app = createMcpTestApp();

    // Auto mode on large law (>80 articles) -> structure-only TOC < 4,000 chars
    const autoRes = await rpc(app, {
      jsonrpc: "2.0",
      id: 30,
      method: "tools/call",
      params: { name: "get_law_toc", arguments: { law: "民法" } },
    });
    const autoBody = (await autoRes.json()) as { result: { content: Array<{ text: string }> } };
    const autoText = autoBody.result.content[0].text;
    expect(autoText.length).toBeLessThan(4000);
    expect(autoText).toContain("目次（章節構成）");
    expect(autoText).toContain("- 第五章 不法行為 (第709条〜第724条の2)");
    expect(autoText).toContain('query="不法行為"');
    expect(autoText).not.toContain("- 第709条（不法行為による損害賠償）");

    // Query filter on large law -> matching articles only
    const queryRes = await rpc(app, {
      jsonrpc: "2.0",
      id: 31,
      method: "tools/call",
      params: { name: "get_law_toc", arguments: { law: "民法", query: "不法行為" } },
    });
    const queryBody = (await queryRes.json()) as { result: { content: Array<{ text: string }> } };
    const queryText = queryBody.result.content[0].text;
    expect(queryText).toContain("- 第709条（不法行為による損害賠償）");
    expect(queryText).toContain("- 第724条の2");
    expect(queryText).not.toContain("- 第1条");

    // Explicit depth="articles" with offset/limit
    const pageRes = await rpc(app, {
      jsonrpc: "2.0",
      id: 32,
      method: "tools/call",
      params: { name: "get_law_toc", arguments: { law: "民法", depth: "articles", offset: 0, limit: 10 } },
    });
    const pageBody = (await pageRes.json()) as { result: { content: Array<{ text: string }> } };
    const pageText = pageBody.result.content[0].text;
    expect(pageText).toContain("- 第1条（総則第1項）");
    expect(pageText).toContain("- 第10条（総則第10項）");
    expect(pageText).toContain("offset=10");
    expect(pageText).not.toContain("- 第11条");

    // Invalid depth -> structured error
    const badDepth = await rpc(app, {
      jsonrpc: "2.0",
      id: 33,
      method: "tools/call",
      params: { name: "get_law_toc", arguments: { law: "民法", depth: "invalid" } },
    });
    const badDepthBody = (await badDepth.json()) as {
      result: { isError: boolean; content: Array<{ text: string }> };
    };
    expect(badDepthBody.result.isError).toBe(true);
    expect(badDepthBody.result.content[0].text).toContain("invalid_arguments");
  });

  it("formats protocol errors and structured tool errors cleanly", async () => {
    const app = createMcpTestApp();

    // Parse error
    const badJson = await rpc(app, "{not-valid-json");
    expect(badJson.status).toBe(400);
    expect(((await badJson.json()) as { error: { code: number } }).error.code).toBe(-32700);

    // Unknown method
    const badMethod = await rpc(app, { jsonrpc: "2.0", id: 20, method: "prompts/list" });
    expect(badMethod.status).toBe(200);
    expect(((await badMethod.json()) as { error: { code: number } }).error.code).toBe(-32601);

    // Unknown tool
    const badTool = await rpc(app, {
      jsonrpc: "2.0",
      id: 21,
      method: "tools/call",
      params: { name: "delete_law", arguments: {} },
    });
    const badToolJson = (await badTool.json()) as { result: { isError: boolean; content: Array<{ text: string }> } };
    expect(badToolJson.result.isError).toBe(true);
    expect(badToolJson.result.content[0].text).toContain("unknown_tool");

    // Ambiguous law resolution error inside tool call
    const ambigTool = await rpc(app, {
      jsonrpc: "2.0",
      id: 22,
      method: "tools/call",
      params: { name: "get_law_toc", arguments: { law: "福祉" } },
    });
    const ambigJson = (await ambigTool.json()) as { result: { isError: boolean; content: Array<{ text: string }> } };
    expect(ambigJson.result.isError).toBe(true);
    expect(ambigJson.result.content[0].text).toContain('"code": "ambiguous"');
    expect(ambigJson.result.content[0].text).toContain("322AC0000000164");
  });

  it("supports SEP-2640 Skills over MCP (skills/list, skills/get, resources/list, resources/read) with exact SHA-256 and byte-for-byte SKILL.md sync", async () => {
    // 1. Byte-for-byte sync between src/skill.ts and skills/hourei-mcp/SKILL.md
    const diskSkillMd = readFileSync("skills/hourei-mcp/SKILL.md", "utf8");
    expect(SKILL_MD).toBe(diskSkillMd);

    const app = createMcpTestApp();

    // 2. skills/list
    const listRes = await rpc(app, { jsonrpc: "2.0", id: 40, method: "skills/list" });
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as {
      result: {
        resultType: string;
        ttlMs: number;
        cacheScope: string;
        skills: Array<{
          uri: string;
          frontmatter: {
            name: string;
            description: string;
            license: string;
            metadata: { version: string; author: string };
          };
          resources: Array<{ uri: string; digest: string; size: number }>;
        }>;
      };
    };
    expect(listJson.result.resultType).toBe("complete");
    expect(listJson.result.ttlMs).toBe(3600000);
    expect(listJson.result.cacheScope).toBe("public");
    expect(listJson.result.skills).toHaveLength(1);

    const listedSkill = listJson.result.skills[0];
    expect(listedSkill.uri).toBe(SKILL_URI);
    expect(listedSkill.frontmatter).toEqual(SKILL_FRONTMATTER);
    expect(listedSkill.frontmatter.name).toBe("hourei-mcp");
    expect(listedSkill.frontmatter.license).toBe("MIT");
    expect(listedSkill.frontmatter.metadata).toEqual({
      version: "1.0.0",
      author: "Kan Ninomiya / kandotrun",
    });
    expect(listedSkill.resources).toHaveLength(1);
    expect(listedSkill.resources[0].uri).toBe(SKILL_URI);
    expect(listedSkill.resources[0].digest).toMatch(/^sha256:[0-9a-f]{64}$/);

    // 3. skills/get (hit)
    const getHitRes = await rpc(app, {
      jsonrpc: "2.0",
      id: 41,
      method: "skills/get",
      params: { uri: SKILL_URI },
    });
    expect(getHitRes.status).toBe(200);
    const getHitJson = (await getHitRes.json()) as {
      result: {
        resultType: string;
        ttlMs: number;
        cacheScope: string;
        skill: typeof listedSkill;
      };
    };
    expect(getHitJson.result.resultType).toBe("complete");
    expect(getHitJson.result.ttlMs).toBe(3600000);
    expect(getHitJson.result.cacheScope).toBe("public");
    expect(getHitJson.result.skill).toEqual(listedSkill);

    // 4. skills/get (miss -> -32002 with data.uri)
    const missingSkillUri = "skill://nonexistent/SKILL.md";
    const getMissRes = await rpc(app, {
      jsonrpc: "2.0",
      id: 42,
      method: "skills/get",
      params: { uri: missingSkillUri },
    });
    expect(getMissRes.status).toBe(200);
    const getMissJson = (await getMissRes.json()) as {
      error: { code: number; message: string; data: { uri: string } };
    };
    expect(getMissJson.error.code).toBe(-32002);
    expect(getMissJson.error.data).toEqual({ uri: missingSkillUri });

    // 5. resources/list
    const resListRes = await rpc(app, { jsonrpc: "2.0", id: 43, method: "resources/list" });
    expect(resListRes.status).toBe(200);
    const resListJson = (await resListRes.json()) as {
      result: {
        ttlMs: number;
        cacheScope: string;
        resources: Array<{ uri: string; name: string; description: string; mimeType: string }>;
      };
    };
    expect(resListJson.result.ttlMs).toBe(3600000);
    expect(resListJson.result.cacheScope).toBe("public");
    expect(resListJson.result.resources).toEqual([
      {
        uri: SKILL_URI,
        name: "hourei-mcp",
        description: SKILL_FRONTMATTER.description,
        mimeType: "text/markdown",
      },
    ]);

    // 6. resources/read (hit) & verify SHA-256 digest + UTF-8 byteLength match actual bytes
    const readHitRes = await rpc(app, {
      jsonrpc: "2.0",
      id: 44,
      method: "resources/read",
      params: { uri: SKILL_URI },
    });
    expect(readHitRes.status).toBe(200);
    const readHitJson = (await readHitRes.json()) as {
      result: {
        ttlMs: number;
        cacheScope: string;
        contents: Array<{ uri: string; mimeType: string; text: string }>;
      };
    };
    expect(readHitJson.result.ttlMs).toBe(3600000);
    expect(readHitJson.result.cacheScope).toBe("public");
    expect(readHitJson.result.contents).toHaveLength(1);
    const content = readHitJson.result.contents[0];
    expect(content.uri).toBe(SKILL_URI);
    expect(content.mimeType).toBe("text/markdown");
    expect(content.text).toBe(diskSkillMd);

    const expectedBytes = Buffer.from(content.text, "utf8");
    const expectedDigest = `sha256:${createHash("sha256").update(expectedBytes).digest("hex")}`;
    expect(listedSkill.resources[0].digest).toBe(expectedDigest);
    expect(listedSkill.resources[0].size).toBe(expectedBytes.byteLength);

    // 7. resources/read (miss -> -32002 with data.uri)
    const missingResourceUri = "skill://hourei-mcp/MISSING.md";
    const readMissRes = await rpc(app, {
      jsonrpc: "2.0",
      id: 45,
      method: "resources/read",
      params: { uri: missingResourceUri },
    });
    expect(readMissRes.status).toBe(200);
    const readMissJson = (await readMissRes.json()) as {
      error: { code: number; message: string; data: { uri: string } };
    };
    expect(readMissJson.error.code).toBe(-32002);
    expect(readMissJson.error.data).toEqual({ uri: missingResourceUri });
  });
});
