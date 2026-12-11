export interface EgovLawInfo {
  law_type: string;
  law_id: string;
  law_num: string;
  law_num_era?: string;
  law_num_year?: number;
  law_num_type?: string;
  law_num_num?: string;
  promulgation_date?: string;
}

export interface EgovRevisionInfo {
  law_revision_id: string;
  law_type: string;
  law_title: string;
  law_title_kana?: string | null;
  abbrev?: string | null;
  category?: string | null;
  updated?: string | null;
  amendment_promulgate_date?: string | null;
  amendment_enforcement_date?: string | null;
  amendment_enforcement_comment?: string | null;
  amendment_scheduled_enforcement_date?: string | null;
  amendment_law_id?: string | null;
  amendment_law_title?: string | null;
  amendment_law_title_kana?: string | null;
  amendment_law_num?: string | null;
  amendment_type?: string | null;
  repeal_status?: string | null;
  repeal_date?: string | null;
  remain_in_force?: boolean;
  mission?: string | null;
  current_revision_status?: string | null;
}

export interface EgovLawsResponse {
  total_count: number;
  count: number;
  next_offset: number | null;
  laws: Array<{
    law_info: EgovLawInfo;
    revision_info: EgovRevisionInfo;
    current_revision_info?: EgovRevisionInfo;
  }>;
}

export interface EgovKeywordSentence {
  position: string;
  text: string;
}

export interface EgovKeywordResponse {
  total_count: number;
  sentence_count: number;
  next_offset: number | null;
  items: Array<{
    law_info: EgovLawInfo;
    revision_info: EgovRevisionInfo;
    sentences: EgovKeywordSentence[];
  }>;
}

export interface EgovAstElement {
  tag: string;
  attr?: Record<string, string>;
  children?: EgovAstNode[];
}

export type EgovAstNode = string | EgovAstElement;

export interface EgovLawDataResponse {
  attached_files_info?: unknown;
  law_info: EgovLawInfo;
  revision_info: EgovRevisionInfo;
  law_full_text: EgovAstElement;
}

export interface EgovLawRevisionsResponse {
  law_info: EgovLawInfo;
  revisions: EgovRevisionInfo[];
}

export interface LawSummary {
  lawId: string;
  lawRevisionId: string;
  lawNum: string;
  lawType: string;
  title: string;
  titleKana: string | null;
  abbrev: string | null;
  category: string | null;
  promulgationDate: string | null;
  enforcementDate: string | null;
  updated: string | null;
  repealStatus: string | null;
  sourceUrl: string;
}

export interface KeywordHit {
  law: LawSummary;
  snippets: Array<{
    position: string;
    text: string;
    markdown: string;
  }>;
}

export interface LawMetadata {
  lawId: string;
  lawRevisionId: string;
  lawNum: string;
  lawType: string;
  title: string;
  titleKana: string | null;
  abbrev: string | null;
  category: string | null;
  promulgationDate: string | null;
  enforcementDate: string | null;
  updated: string | null;
  sourceUrl: string;
}

export interface TocHeading {
  level: "part" | "chapter" | "section" | "subsection" | "division" | "suppl";
  num: string | null;
  title: string;
  provision: "main" | "suppl";
}

export interface TocArticleEntry {
  num: string;
  title: string;
  caption: string | null;
  provision: "main" | "suppl";
  path: string[];
}

export interface LawToc {
  law: LawMetadata;
  totalArticles: number;
  mainArticles: number;
  supplArticles: number;
  headings: TocHeading[];
  articles: TocArticleEntry[];
}

export type TocDepth = "auto" | "chapters" | "articles";

export interface TocViewOptions {
  query?: string;
  depth?: TocDepth;
  offset?: number;
  limit?: number;
}

export interface TocSectionSummary {
  path: string[];
  firstArticle: string;
  lastArticle: string;
  articleCount: number;
  provision: "main" | "suppl";
}

export interface LawTocView {
  law: LawMetadata;
  totalArticles: number;
  mainArticles: number;
  supplArticles: number;
  mode: "chapters" | "articles";
  query: string | null;
  matchedArticles: number;
  offset: number;
  limit: number;
  nextOffset: number | null;
  headings: TocHeading[];
  sections: TocSectionSummary[];
  articles: TocArticleEntry[];
  allMatchedArticles: TocArticleEntry[];
}

export interface ParsedArticle {
  num: string;
  title: string;
  caption: string | null;
  provision: "main" | "suppl";
  path: string[];
  markdown: string;
  text: string;
}

export interface StructuredErrorBody {
  error: {
    code: string;
    message: string;
    retryable: boolean;
    hint: string;
    candidates?: LawSummary[];
  };
}
