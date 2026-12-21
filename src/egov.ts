import type {
  EgovKeywordResponse,
  EgovLawDataResponse,
  EgovLawInfo,
  EgovLawRevisionsResponse,
  EgovLawsResponse,
  EgovRevisionInfo,
  KeywordHit,
  LawSummary,
  StructuredErrorBody,
} from "./types.ts";

export const EGOV_API_BASE = "https://laws.e-gov.go.jp/api/2";
export const USER_AGENT = "hourei.2-38.com/1.0";
export const SEARCH_CACHE_TTL = 3600;
export const LAW_DATA_CACHE_TTL = 86400;
export const UPSTREAM_TIMEOUT_MS = 15000;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly hint: string;
  readonly candidates?: LawSummary[];

  constructor(params: {
    status: number;
    code: string;
    message: string;
    retryable: boolean;
    hint: string;
    candidates?: LawSummary[];
  }) {
    super(params.message);
    this.name = "ApiError";
    this.status = params.status;
    this.code = params.code;
    this.retryable = params.retryable;
    this.hint = params.hint;
    this.candidates = params.candidates;
  }

  toJSON(): StructuredErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        retryable: this.retryable,
        hint: this.hint,
        ...(this.candidates && this.candidates.length > 0 ? { candidates: this.candidates } : {}),
      },
    };
  }
}

export function buildSourceUrl(lawId: string): string {
  return `https://laws.e-gov.go.jp/law/${encodeURIComponent(lawId)}`;
}

export function toLawSummary(lawInfo: EgovLawInfo, revInfo: EgovRevisionInfo): LawSummary {
  return {
    lawId: lawInfo.law_id,
    lawRevisionId: revInfo.law_revision_id,
    lawNum: lawInfo.law_num,
    lawType: lawInfo.law_type || revInfo.law_type,
    title: revInfo.law_title,
    titleKana: revInfo.law_title_kana || null,
    abbrev: revInfo.abbrev && revInfo.abbrev.trim() !== "" ? revInfo.abbrev.trim() : null,
    category: revInfo.category || null,
    promulgationDate: lawInfo.promulgation_date || null,
    enforcementDate: revInfo.amendment_enforcement_date || null,
    updated: revInfo.updated || null,
    repealStatus: revInfo.repeal_status || null,
    sourceUrl: buildSourceUrl(lawInfo.law_id),
  };
}

const NAMED_ENTITIES = new Map<string, string>([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", " "],
]);

function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (match, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
        ? String.fromCodePoint(code)
        : match;
    }
    if (entity.startsWith("#")) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
        ? String.fromCodePoint(code)
        : match;
    }
    return NAMED_ENTITIES.get(entity.toLowerCase()) ?? match;
  });
}

export function stripHighlightHtml(html: string): { text: string; markdown: string } {
  const withHighlights = html.replace(/<span\b[^>]*>([\s\S]*?)<\/span\s*>/gi, (_m, inner: string) => {
    const stripped = inner.replace(/<[^>]+>/g, "");
    const visible = decodeHtmlEntities(stripped).replace(/[\s\u00a0\u3000]+/g, "");
    return visible ? `**${stripped}**` : stripped;
  });

  const markdown = decodeHtmlEntities(withHighlights.replace(/<[^>]+>/g, "")).trim();
  const text = decodeHtmlEntities(html.replace(/<[^>]+>/g, "")).trim();
  return { text, markdown };
}

export function looksLikeDirectLawIdentifier(raw: string): boolean {
  const input = raw.trim();
  if (!input) return false;

  // e-Gov law_revision_id: e.g. 323AC0000000138_20250601_504AC0000000068
  if (/^[0-9A-Za-z]+_[0-9]{8}_[0-9A-Za-z]+$/.test(input)) {
    return true;
  }

  // e-Gov law_id: e.g. 323AC0000000138 (alphanumeric, at least 10 chars with digits and uppercase letters)
  if (/^[0-9A-Z]{10,24}$/i.test(input) && /\d/.test(input) && /[A-Z]/i.test(input)) {
    return true;
  }

  // Japanese law_num: e.g. 昭和二十三年法律第百三十八号, 令和五年政令第百号
  if (/^(明治|大正|昭和|平成|令和).+第.+号$/.test(input)) {
    return true;
  }

  return false;
}

function normalizeTitleForMatch(s: string): string {
  return s.replace(/[\s\u3000]+/g, "").trim();
}

export interface SearchLawsParams {
  query?: string;
  lawType?: string;
  categoryCd?: string;
  limit?: number;
  offset?: number;
}

export interface SearchLawsResult {
  totalCount: number;
  count: number;
  offset: number;
  limit: number;
  nextOffset: number | null;
  laws: LawSummary[];
}

export interface SearchKeywordParams {
  keyword: string;
  lawType?: string;
  limit?: number;
  offset?: number;
}

export interface SearchKeywordResult {
  keyword: string;
  totalCount: number;
  sentenceCount: number;
  offset: number;
  limit: number;
  nextOffset: number | null;
  items: KeywordHit[];
}

export interface ResolvedLaw {
  lawId: string;
  resolvedFrom: "direct" | "title" | "abbrev" | "best_act";
  matchedLaw?: LawSummary;
}

interface CacheLike {
  match(request: Request | string): Promise<Response | undefined>;
  put(request: Request | string, response: Response): Promise<void>;
}

function getDefaultCache(): CacheLike | null {
  try {
    if (typeof caches !== "undefined" && caches && "default" in caches) {
      return (caches as unknown as { default: CacheLike }).default ?? null;
    }
  } catch {
    // Ignore when Cache API is unavailable (e.g., Node unit test environment).
  }
  return null;
}

export interface EgovClientOptions {
  fetchFn?: typeof fetch;
  cache?: CacheLike | null;
  baseUrl?: string;
  timeoutMs?: number;
}

export class EgovClient {
  private readonly fetchFn: typeof fetch;
  private readonly cache: CacheLike | null;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(options: EgovClientOptions = {}) {
    this.fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.cache = options.cache !== undefined ? options.cache : getDefaultCache();
    this.baseUrl = (options.baseUrl ?? EGOV_API_BASE).replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? UPSTREAM_TIMEOUT_MS;
  }

  private async fetchJson<T>(path: string, ttlSeconds: number): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const cacheKey = new Request(url, { method: "GET" });

    if (this.cache) {
      try {
        const cached = await this.cache.match(cacheKey);
        if (cached) {
          return (await cached.json()) as T;
        }
      } catch {
        // Proceed to upstream fetch if cache read fails.
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": USER_AGENT,
        },
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      const isAbort =
        err instanceof Error && (err.name === "AbortError" || /abort|timeout/i.test(err.message));
      if (isAbort) {
        throw new ApiError({
          status: 504,
          code: "upstream_timeout",
          message: "e-Gov Law API v2 request timed out.",
          retryable: true,
          hint: "Retry the request shortly; the upstream e-Gov API may be temporarily slow.",
        });
      }
      throw new ApiError({
        status: 502,
        code: "upstream_unavailable",
        message: "Failed to connect to e-Gov Law API v2.",
        retryable: true,
        hint: "Retry the request shortly.",
      });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      let upstreamMessage = `e-Gov Law API returned HTTP ${response.status}.`;
      try {
        const errBody = (await response.json()) as { message?: string; code?: string };
        if (errBody && typeof errBody.message === "string" && errBody.message.trim()) {
          upstreamMessage = errBody.message.trim();
        }
      } catch {
        // Keep fallback message when body is not JSON.
      }

      if (response.status === 400) {
        throw new ApiError({
          status: 400,
          code: "invalid_request",
          message: upstreamMessage,
          retryable: false,
          hint: "Check query parameters (law_type, category_cd, limit, offset, or law identifier).",
        });
      }

      if (response.status === 404) {
        throw new ApiError({
          status: 404,
          code: "not_found",
          message: upstreamMessage,
          retryable: false,
          hint: "Verify the law_id, law_num, or search first using /v1/laws or search_laws.",
        });
      }

      if (response.status === 429) {
        throw new ApiError({
          status: 502,
          code: "upstream_rate_limited",
          message: upstreamMessage,
          retryable: true,
          hint: "e-Gov Law API is rate limiting requests; retry after a short delay.",
        });
      }

      throw new ApiError({
        status: 502,
        code: "upstream_error",
        message: upstreamMessage,
        retryable: response.status >= 500,
        hint: "Upstream e-Gov Law API returned an error; retry shortly if persistent.",
      });
    }

    const rawText = await response.text();
    let parsed: T;
    try {
      parsed = JSON.parse(rawText) as T;
    } catch {
      throw new ApiError({
        status: 502,
        code: "upstream_invalid_json",
        message: "e-Gov Law API returned non-JSON data.",
        retryable: true,
        hint: "Retry the request shortly.",
      });
    }

    if (this.cache) {
      try {
        const toCache = new Response(rawText, {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": `public, max-age=${Math.min(3600, ttlSeconds)}, s-maxage=${ttlSeconds}`,
          },
        });
        await this.cache.put(cacheKey, toCache);
      } catch {
        // Ignore cache write errors.
      }
    }

    return parsed;
  }

  async searchLaws(params: SearchLawsParams = {}): Promise<SearchLawsResult> {
    const limit = clampInt(params.limit, 20, 1, 100);
    const offset = clampInt(params.offset, 0, 0, 10000);

    const qs = new URLSearchParams();
    if (params.query && params.query.trim()) {
      qs.set("law_title", params.query.trim());
    }
    if (params.lawType && params.lawType.trim()) {
      qs.set("law_type", params.lawType.trim());
    }
    if (params.categoryCd && params.categoryCd.trim()) {
      qs.set("category_cd", params.categoryCd.trim());
    }
    qs.set("limit", String(limit));
    qs.set("offset", String(offset));

    const data = await this.fetchJson<EgovLawsResponse>(
      `/laws?${qs.toString()}`,
      SEARCH_CACHE_TTL,
    );

    const laws = (data.laws ?? []).map((entry) =>
      toLawSummary(entry.law_info, entry.current_revision_info ?? entry.revision_info),
    );

    return {
      totalCount: data.total_count ?? laws.length,
      count: data.count ?? laws.length,
      offset,
      limit,
      nextOffset: data.next_offset ?? null,
      laws,
    };
  }

  async searchKeyword(params: SearchKeywordParams): Promise<SearchKeywordResult> {
    const keyword = params.keyword.trim();
    if (!keyword) {
      throw new ApiError({
        status: 400,
        code: "invalid_request",
        message: "Keyword query parameter is required.",
        retryable: false,
        hint: "Provide a non-empty Japanese or alphanumeric keyword (e.g. ?q=宿泊者名簿).",
      });
    }

    const limit = clampInt(params.limit, 20, 1, 100);
    const offset = clampInt(params.offset, 0, 0, 10000);

    const qs = new URLSearchParams();
    qs.set("keyword", keyword);
    if (params.lawType && params.lawType.trim()) {
      qs.set("law_type", params.lawType.trim());
    }
    qs.set("limit", String(limit));
    qs.set("offset", String(offset));

    const data = await this.fetchJson<EgovKeywordResponse>(
      `/keyword?${qs.toString()}`,
      SEARCH_CACHE_TTL,
    );

    const items: KeywordHit[] = (data.items ?? []).map((item) => ({
      law: toLawSummary(item.law_info, item.revision_info),
      snippets: (item.sentences ?? []).map((s) => {
        const cleaned = stripHighlightHtml(s.text ?? "");
        return {
          position: s.position,
          text: cleaned.text,
          markdown: cleaned.markdown,
        };
      }),
    }));

    return {
      keyword,
      totalCount: data.total_count ?? items.length,
      sentenceCount: data.sentence_count ?? items.reduce((acc, i) => acc + i.snippets.length, 0),
      offset,
      limit,
      nextOffset: data.next_offset ?? null,
      items,
    };
  }

  async getLawData(lawIdOrNumOrRev: string): Promise<EgovLawDataResponse> {
    const id = lawIdOrNumOrRev.trim();
    if (!id) {
      throw new ApiError({
        status: 400,
        code: "invalid_request",
        message: "Law identifier is required.",
        retryable: false,
        hint: "Provide a law_id (e.g. 323AC0000000138) or law title (e.g. 旅館業法).",
      });
    }
    return this.fetchJson<EgovLawDataResponse>(
      `/law_data/${encodeURIComponent(id)}`,
      LAW_DATA_CACHE_TTL,
    );
  }

  async getLawRevisions(lawIdOrNum: string): Promise<EgovLawRevisionsResponse> {
    const id = lawIdOrNum.trim();
    if (!id) {
      throw new ApiError({
        status: 400,
        code: "invalid_request",
        message: "Law identifier is required.",
        retryable: false,
        hint: "Provide a law_id (e.g. 323AC0000000138) or law title (e.g. 旅館業法).",
      });
    }
    return this.fetchJson<EgovLawRevisionsResponse>(
      `/law_revisions/${encodeURIComponent(id)}`,
      LAW_DATA_CACHE_TTL,
    );
  }

  async resolveLawId(queryOrId: string): Promise<ResolvedLaw> {
    const input = queryOrId.trim();
    if (!input) {
      throw new ApiError({
        status: 400,
        code: "invalid_request",
        message: "Law identifier or title is required.",
        retryable: false,
        hint: "Pass a law_id (e.g. 323AC0000000138) or Japanese law title (e.g. 旅館業法).",
      });
    }

    if (looksLikeDirectLawIdentifier(input)) {
      return { lawId: input, resolvedFrom: "direct" };
    }

    const search = await this.searchLaws({ query: input, limit: 10 });
    const candidates = search.laws;

    if (candidates.length === 0) {
      throw new ApiError({
        status: 404,
        code: "not_found",
        message: `No Japanese law matched "${input}".`,
        retryable: false,
        hint: "Try searching with a shorter title keyword via /v1/laws?q=... or search_laws, or pass an exact law_id.",
      });
    }

    const normInput = normalizeTitleForMatch(input);
    const activeCandidates = candidates.filter((c) => c.repealStatus !== "Repeal");
    const pool = activeCandidates.length > 0 ? activeCandidates : candidates;

    // 1. Exact title match (prefer Act)
    const exactTitle = pool.filter((c) => normalizeTitleForMatch(c.title) === normInput);
    if (exactTitle.length === 1) {
      return { lawId: exactTitle[0].lawId, resolvedFrom: "title", matchedLaw: exactTitle[0] };
    }
    if (exactTitle.length > 1) {
      const exactTitleActs = exactTitle.filter((c) => c.lawType === "Act");
      if (exactTitleActs.length === 1) {
        return {
          lawId: exactTitleActs[0].lawId,
          resolvedFrom: "title",
          matchedLaw: exactTitleActs[0],
        };
      }
    }

    // 2. Exact abbreviation match (abbrev may contain multiple separated by 、 or , or spaces)
    const exactAbbrev = pool.filter((c) => {
      if (!c.abbrev) return false;
      const parts = c.abbrev
        .split(/[、,・/\s\u3000]+/)
        .map(normalizeTitleForMatch)
        .filter(Boolean);
      return normalizeTitleForMatch(c.abbrev) === normInput || parts.includes(normInput);
    });
    if (exactAbbrev.length === 1) {
      return { lawId: exactAbbrev[0].lawId, resolvedFrom: "abbrev", matchedLaw: exactAbbrev[0] };
    }
    if (exactAbbrev.length > 1) {
      const exactAbbrevActs = exactAbbrev.filter((c) => c.lawType === "Act");
      if (exactAbbrevActs.length === 1) {
        return {
          lawId: exactAbbrevActs[0].lawId,
          resolvedFrom: "abbrev",
          matchedLaw: exactAbbrevActs[0],
        };
      }
    }

    // 3. Single candidate overall
    if (pool.length === 1) {
      return { lawId: pool[0].lawId, resolvedFrom: "best_act", matchedLaw: pool[0] };
    }

    // 4. Single Act among results (common when a law also has CabinetOrder / MinisterialOrdinance)
    const acts = pool.filter((c) => c.lawType === "Act");
    if (acts.length === 1) {
      return { lawId: acts[0].lawId, resolvedFrom: "best_act", matchedLaw: acts[0] };
    }

    // 5. Ambiguous: multiple matching laws/acts
    throw new ApiError({
      status: 400,
      code: "ambiguous",
      message: `Multiple laws matched "${input}". Specify an exact law_id or full law title.`,
      retryable: false,
      hint: "Pick one lawId from candidates and retry using that law_id.",
      candidates: pool.slice(0, 10),
    });
  }
}

function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  const n = Math.trunc(value);
  if (n < min) return min;
  if (n > max) return max;
  return n;
}
