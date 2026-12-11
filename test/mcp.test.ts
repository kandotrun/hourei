import { describe, expect, it, vi } from "vitest";
import { EgovClient } from "../src/egov.ts";
import { createApp } from "../src/index.ts";
import {
  SAMPLE_AMBIGUOUS_SEARCH_RESPONSE,
  SAMPLE_KEYWORD_RESPONSE,
  SAMPLE_LAWS_SEARCH_RESPONSE,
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
      return new Response(JSON.stringify(SAMPLE_LAWS_SEARCH_RESPONSE), { status: 200 });
    }
    if (parsed.pathname === "/api/2/keyword") {
      return new Response(JSON.stringify(SAMPLE_KEYWORD_RESPONSE), { status: 200 });
    }
    if (parsed.pathname === "/api/2/law_data/323AC0000000138") {
      return new Response(JSON.stringify(SAMPLE_RYOKAN_LAW_DATA), { status: 200 });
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
      result: { protocolVersion: string; serverInfo: { name: string }; capabilities: { tools: unknown } };
    };
    expect(initJson.result.protocolVersion).toBe("2025-06-18");
    expect(initJson.result.serverInfo.name).toBe("hourei.2-38.com");
    expect(initJson.result.capabilities.tools).toBeDefined();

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
  });

  it("executes all 6 tools cleanly via tools/call", async () => {
    const app = createMcpTestApp();

    // 1. search_laws
    const r1 = await rpc(app, {
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: { name: "search_laws", arguments: { query: "旅館業法" } },
    });
    const b1 = (await r1.json()) as { result: { content: Array<{ text: string }>; isError?: boolean } };
    expect(b1.result.isError).toBeUndefined();
    expect(b1.result.content[0].text).toContain("323AC0000000138");

    // 2. search_law_text
    const r2 = await rpc(app, {
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: { name: "search_law_text", arguments: { keyword: "宿泊者名簿" } },
    });
    const b2 = (await r2.json()) as { result: { content: Array<{ text: string }> } };
    expect(b2.result.content[0].text).toContain("**宿泊者名簿**");

    // 3. get_law_toc
    const r3 = await rpc(app, {
      jsonrpc: "2.0",
      id: 12,
      method: "tools/call",
      params: { name: "get_law_toc", arguments: { law: "旅館業法" } },
    });
    const b3 = (await r3.json()) as { result: { content: Array<{ text: string }> } };
    expect(b3.result.content[0].text).toContain("（宿泊者名簿）");

    // 4. get_law_article
    const r4 = await rpc(app, {
      jsonrpc: "2.0",
      id: 13,
      method: "tools/call",
      params: { name: "get_law_article", arguments: { law: "旅館業法", article: "第六条の二" } },
    });
    const b4 = (await r4.json()) as { result: { content: Array<{ text: string }> } };
    expect(b4.result.content[0].text).toContain("### 第六条の二（特例）");

    // 5. get_law_markdown (with pagination metadata)
    const r5 = await rpc(app, {
      jsonrpc: "2.0",
      id: 14,
      method: "tools/call",
      params: { name: "get_law_markdown", arguments: { law: "323AC0000000138", offset: 0, limit: 2 } },
    });
    const b5 = (await r5.json()) as { result: { content: Array<{ text: string }> } };
    expect(b5.result.content[0].text).toContain("# 旅館業法");
    expect(b5.result.content[0].text).toContain('"nextOffset": 2');

    // 6. get_law_revisions
    const r6 = await rpc(app, {
      jsonrpc: "2.0",
      id: 15,
      method: "tools/call",
      params: { name: "get_law_revisions", arguments: { law: "旅館業法", limit: 5 } },
    });
    const b6 = (await r6.json()) as { result: { content: Array<{ text: string }> } };
    expect(b6.result.content[0].text).toContain("323AC0000000138_20250601_504AC0000000068");
  });

  it("formats protocol errors and structured tool errors cleanly", async () => {
    const app = createMcpTestApp();

    // Parse error
    const badJson = await rpc(app, "{not-valid-json");
    expect(badJson.status).toBe(400);
    expect(((await badJson.json()) as { error: { code: number } }).error.code).toBe(-32700);

    // Unknown method
    const badMethod = await rpc(app, { jsonrpc: "2.0", id: 20, method: "resources/list" });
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
});
