import { buildSourceUrl } from "./egov.ts";
import type {
  EgovAstElement,
  EgovAstNode,
  EgovLawDataResponse,
  LawMetadata,
  LawToc,
  LawTocView,
  ParsedArticle,
  TocArticleEntry,
  TocHeading,
  TocSectionSummary,
  TocViewOptions,
} from "./types.ts";

export function isAstElement(node: EgovAstNode | undefined | null): node is EgovAstElement {
  return typeof node === "object" && node !== null && typeof node.tag === "string";
}

function getChildren(node: EgovAstElement): EgovAstNode[] {
  return Array.isArray(node.children) ? node.children : [];
}

function findChild(node: EgovAstElement, tag: string): EgovAstElement | undefined {
  return getChildren(node).find((c): c is EgovAstElement => isAstElement(c) && c.tag === tag);
}

function findChildren(node: EgovAstElement, tag: string): EgovAstElement[] {
  return getChildren(node).filter((c): c is EgovAstElement => isAstElement(c) && c.tag === tag);
}

/**
 * Extracts clean readable inline text from any e-Gov AST node.
 * Keeps base text inside <Ruby> and drops <Rt> furigana so legal prose reads naturally.
 */
export function extractInlineText(node: EgovAstNode | undefined | null): string {
  if (node == null) return "";
  if (typeof node === "string") return node;
  if (!isAstElement(node)) return "";

  if (node.tag === "Rt" || node.tag === "Rp") {
    return "";
  }

  if (node.tag === "Ruby") {
    return getChildren(node)
      .filter((child) => !(isAstElement(child) && (child.tag === "Rt" || child.tag === "Rp")))
      .map(extractInlineText)
      .join("");
  }

  if (node.tag === "Sentence") {
    return getChildren(node).map(extractInlineText).join("");
  }

  return getChildren(node).map(extractInlineText).join("");
}

function renderSentenceContainer(node: EgovAstElement): string {
  const children = getChildren(node);
  const columns = children.filter((c): c is EgovAstElement => isAstElement(c) && c.tag === "Column");
  if (columns.length > 0) {
    return columns
      .map((col) =>
        getChildren(col)
          .map((c) => extractInlineText(c).trim())
          .filter(Boolean)
          .join(""),
      )
      .filter(Boolean)
      .join("　");
  }

  const sentences = children.filter(
    (c): c is EgovAstElement => isAstElement(c) && c.tag === "Sentence",
  );
  if (sentences.length > 0) {
    return sentences
      .map((s) => extractInlineText(s).trim())
      .filter(Boolean)
      .join("");
  }

  return extractInlineText(node).trim();
}

function escapeTableCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\r?\n+/g, " ").trim();
}

function renderTableNode(table: EgovAstElement): string {
  const rows: string[][] = [];

  for (const child of getChildren(table)) {
    if (!isAstElement(child)) continue;
    if (child.tag === "TableHeaderRow" || child.tag === "TableRow") {
      const cells: string[] = [];
      for (const cell of getChildren(child)) {
        if (!isAstElement(cell)) continue;
        if (cell.tag === "TableHeaderColumn" || cell.tag === "TableColumn") {
          const cellText = getChildren(cell)
            .map((c) => extractInlineText(c).trim())
            .filter(Boolean)
            .join(" ");
          cells.push(escapeTableCell(cellText));
        }
      }
      if (cells.length > 0) {
        rows.push(cells);
      }
    }
  }

  if (rows.length === 0) return "";

  const colCount = Math.max(...rows.map((r) => r.length));
  const normalized = rows.map((r) => {
    const padded = [...r];
    while (padded.length < colCount) padded.push("");
    return padded;
  });

  const lines: string[] = [];
  lines.push(`| ${normalized[0].join(" | ")} |`);
  lines.push(`| ${Array(colCount).fill("---").join(" | ")} |`);
  for (let i = 1; i < normalized.length; i++) {
    lines.push(`| ${normalized[i].join(" | ")} |`);
  }
  return lines.join("\n");
}

function renderTableStruct(node: EgovAstElement): string {
  const parts: string[] = [];
  const titleNode = findChild(node, "TableStructTitle");
  if (titleNode) {
    const titleText = extractInlineText(titleNode).trim();
    if (titleText) parts.push(`**${titleText}**`);
  }
  for (const child of getChildren(node)) {
    if (!isAstElement(child)) continue;
    if (child.tag === "Table") {
      const rendered = renderTableNode(child);
      if (rendered) parts.push(rendered);
    } else if (child.tag === "Remarks") {
      const remarksText = renderRemarks(child);
      if (remarksText) parts.push(remarksText);
    }
  }
  return parts.join("\n\n");
}

function renderRemarks(node: EgovAstElement): string {
  const lines: string[] = [];
  for (const child of getChildren(node)) {
    if (!isAstElement(child)) continue;
    if (child.tag === "RemarksLabel") {
      const label = extractInlineText(child).trim();
      if (label) lines.push(`**${label}**`);
    } else if (child.tag === "Sentence") {
      const text = extractInlineText(child).trim();
      if (text) lines.push(text);
    } else if (child.tag === "Item") {
      const itemLines = renderItemLike(child, 0);
      if (itemLines) lines.push(itemLines);
    }
  }
  return lines.join("\n");
}

function renderItemLike(node: EgovAstElement, depth: number): string {
  const indent = "  ".repeat(depth);
  const tag = node.tag; // "Item" | "Subitem1" .. "Subitem10"
  const titleNode = findChild(node, `${tag}Title`);
  const sentenceNode = findChild(node, `${tag}Sentence`);

  const title = titleNode ? extractInlineText(titleNode).trim() : "";
  const sentence = sentenceNode ? renderSentenceContainer(sentenceNode) : "";

  const lines: string[] = [];
  if (title && sentence) {
    lines.push(`${indent}- **${title}** ${sentence}`);
  } else if (title) {
    lines.push(`${indent}- **${title}**`);
  } else if (sentence) {
    lines.push(`${indent}- ${sentence}`);
  }

  for (const child of getChildren(node)) {
    if (!isAstElement(child)) continue;
    if (/^Subitem\d+$/.test(child.tag)) {
      const sub = renderItemLike(child, depth + 1);
      if (sub) lines.push(sub);
    } else if (child.tag === "TableStruct") {
      const tbl = renderTableStruct(child);
      if (tbl) lines.push(tbl);
    } else if (child.tag === "Table") {
      const tbl = renderTableNode(child);
      if (tbl) lines.push(tbl);
    } else if (child.tag === "List") {
      const listLine = renderListNode(child, depth + 1);
      if (listLine) lines.push(listLine);
    }
  }

  return lines.join("\n");
}

function renderListNode(node: EgovAstElement, depth: number): string {
  const indent = "  ".repeat(depth);
  const sentenceNode = findChild(node, "ListSentence");
  const text = sentenceNode ? renderSentenceContainer(sentenceNode) : extractInlineText(node).trim();
  if (!text) return "";
  return `${indent}- ${text}`;
}

function renderParagraph(node: EgovAstElement): string {
  const captionNode = findChild(node, "ParagraphCaption");
  const numNode = findChild(node, "ParagraphNum");
  const sentenceNode = findChild(node, "ParagraphSentence");

  const caption = captionNode ? extractInlineText(captionNode).trim() : "";
  const pNum = numNode ? extractInlineText(numNode).trim() : "";
  const sentence = sentenceNode ? renderSentenceContainer(sentenceNode) : "";

  const blocks: string[] = [];
  if (caption) {
    blocks.push(`*${caption}*`);
  }

  if (pNum && sentence) {
    blocks.push(`**${pNum}**　${sentence}`);
  } else if (sentence) {
    blocks.push(sentence);
  } else if (pNum) {
    blocks.push(`**${pNum}**`);
  }

  const itemLines: string[] = [];
  const flushItems = () => {
    if (itemLines.length > 0) {
      blocks.push(itemLines.join("\n"));
      itemLines.length = 0;
    }
  };

  for (const child of getChildren(node)) {
    if (!isAstElement(child)) continue;
    if (child.tag === "Item") {
      const rendered = renderItemLike(child, 0);
      if (rendered) itemLines.push(rendered);
    } else if (child.tag === "List") {
      const rendered = renderListNode(child, 0);
      if (rendered) itemLines.push(rendered);
    } else if (child.tag === "TableStruct") {
      flushItems();
      const tbl = renderTableStruct(child);
      if (tbl) blocks.push(tbl);
    } else if (child.tag === "Table") {
      flushItems();
      const tbl = renderTableNode(child);
      if (tbl) blocks.push(tbl);
    }
  }
  flushItems();

  return blocks.join("\n\n");
}

function markdownToPlainText(md: string): string {
  return md
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/^(\s*)-\s+/gm, "$1")
    .trim();
}

export function renderArticle(
  node: EgovAstElement,
  provision: "main" | "suppl",
  path: string[],
): ParsedArticle {
  const num = (node.attr?.Num ?? "").trim();
  const titleNode = findChild(node, "ArticleTitle");
  const captionNode = findChild(node, "ArticleCaption");

  const title = titleNode ? extractInlineText(titleNode).trim() : num ? `第${num}条` : "";
  const caption = captionNode ? extractInlineText(captionNode).trim() || null : null;

  const heading = caption ? `### ${title}${caption}` : `### ${title}`;
  const blocks: string[] = [heading];

  for (const child of getChildren(node)) {
    if (!isAstElement(child)) continue;
    if (child.tag === "Paragraph") {
      const rendered = renderParagraph(child);
      if (rendered) blocks.push(rendered);
    } else if (child.tag === "SupplNote") {
      const note = extractInlineText(child).trim();
      if (note) blocks.push(`> ${note}`);
    } else if (child.tag === "TableStruct") {
      const tbl = renderTableStruct(child);
      if (tbl) blocks.push(tbl);
    }
  }

  const markdown = blocks.join("\n\n");
  return {
    num,
    title,
    caption,
    provision,
    path: [...path],
    markdown,
    text: markdownToPlainText(markdown),
  };
}

export function extractLawMetadata(lawData: EgovLawDataResponse): LawMetadata {
  const { law_info: info, revision_info: rev } = lawData;
  return {
    lawId: info.law_id,
    lawRevisionId: rev.law_revision_id,
    lawNum: info.law_num,
    lawType: info.law_type || rev.law_type,
    title: rev.law_title,
    titleKana: rev.law_title_kana || null,
    abbrev: rev.abbrev && rev.abbrev.trim() !== "" ? rev.abbrev.trim() : null,
    category: rev.category || null,
    promulgationDate: info.promulgation_date || null,
    enforcementDate: rev.amendment_enforcement_date || null,
    updated: rev.updated || null,
    sourceUrl: buildSourceUrl(info.law_id),
  };
}

const HIERARCHY_TAG_MAP: Record<
  string,
  { level: TocHeading["level"]; titleTag: string; mdLevel: number }
> = {
  Part: { level: "part", titleTag: "PartTitle", mdLevel: 2 },
  Chapter: { level: "chapter", titleTag: "ChapterTitle", mdLevel: 2 },
  Section: { level: "section", titleTag: "SectionTitle", mdLevel: 3 },
  Subsection: { level: "subsection", titleTag: "SubsectionTitle", mdLevel: 4 },
  Division: { level: "division", titleTag: "DivisionTitle", mdLevel: 4 },
};

export type SupplProvisionEntry =
  | { kind: "paragraph"; markdown: string }
  | { kind: "article"; article: ParsedArticle };

export interface ParsedLawStructure {
  law: LawMetadata;
  enactStatement: string | null;
  preamble: string | null;
  mainDirectParagraphs: string[];
  headings: TocHeading[];
  articles: ParsedArticle[];
  supplSections: Array<{
    label: string;
    amendLawNum: string | null;
    directParagraphs: string[];
    articles: ParsedArticle[];
    entries: SupplProvisionEntry[];
  }>;
  appdxTables: Array<{ title: string; markdown: string }>;
}

export function parseLawStructure(lawData: EgovLawDataResponse): ParsedLawStructure {
  const law = extractLawMetadata(lawData);
  const headings: TocHeading[] = [];
  const articles: ParsedArticle[] = [];
  const mainDirectParagraphs: string[] = [];
  const supplSections: ParsedLawStructure["supplSections"] = [];
  const appdxTables: ParsedLawStructure["appdxTables"] = [];

  const lawBody = findChild(lawData.law_full_text, "LawBody");
  if (!lawBody) {
    return {
      law,
      enactStatement: null,
      preamble: null,
      mainDirectParagraphs,
      headings,
      articles,
      supplSections,
      appdxTables,
    };
  }

  const enactNode = findChild(lawBody, "EnactStatement");
  const enactStatement = enactNode ? extractInlineText(enactNode).trim() || null : null;

  const preambleNode = findChild(lawBody, "Preamble");
  const preamble = preambleNode
    ? getChildren(preambleNode)
        .filter((c): c is EgovAstElement => isAstElement(c) && c.tag === "Paragraph")
        .map(renderParagraph)
        .filter(Boolean)
        .join("\n\n") || null
    : null;

  const walkContainer = (
    container: EgovAstElement,
    provision: "main" | "suppl",
    path: string[],
    outArticles: ParsedArticle[],
  ) => {
    for (const child of getChildren(container)) {
      if (!isAstElement(child)) continue;

      if (child.tag === "Article") {
        const parsed = renderArticle(child, provision, path);
        articles.push(parsed);
        outArticles.push(parsed);
      } else if (child.tag in HIERARCHY_TAG_MAP) {
        const spec = HIERARCHY_TAG_MAP[child.tag];
        const titleNode = findChild(child, spec.titleTag);
        const headingTitle = titleNode ? extractInlineText(titleNode).trim() : "";
        if (headingTitle) {
          headings.push({
            level: spec.level,
            num: child.attr?.Num ?? null,
            title: headingTitle,
            provision,
          });
        }
        const nextPath = headingTitle ? [...path, headingTitle] : path;
        walkContainer(child, provision, nextPath, outArticles);
      }
    }
  };

  const mainProvision = findChild(lawBody, "MainProvision");
  if (mainProvision) {
    for (const child of getChildren(mainProvision)) {
      if (isAstElement(child) && child.tag === "Paragraph") {
        const rendered = renderParagraph(child);
        if (rendered) mainDirectParagraphs.push(rendered);
      }
    }
    const mainList: ParsedArticle[] = [];
    walkContainer(mainProvision, "main", [], mainList);
  }

  for (const suppl of findChildren(lawBody, "SupplProvision")) {
    const labelNode = findChild(suppl, "SupplProvisionLabel");
    const baseLabel = labelNode ? extractInlineText(labelNode).trim() : "附則";
    const amendLawNum = suppl.attr?.AmendLawNum?.trim() || null;
    const fullLabel = amendLawNum ? `${baseLabel}（${amendLawNum}）` : baseLabel;

    headings.push({
      level: "suppl",
      num: amendLawNum,
      title: fullLabel,
      provision: "suppl",
    });

    const directParagraphs: string[] = [];
    const supplArticles: ParsedArticle[] = [];
    const supplEntries: SupplProvisionEntry[] = [];
    for (const child of getChildren(suppl)) {
      if (!isAstElement(child)) continue;
      if (child.tag === "Paragraph") {
        const rendered = renderParagraph(child);
        if (rendered) {
          directParagraphs.push(rendered);
          supplEntries.push({ kind: "paragraph", markdown: rendered });
        }
      } else if (child.tag === "Article") {
        const parsed = renderArticle(child, "suppl", [fullLabel]);
        articles.push(parsed);
        supplArticles.push(parsed);
        supplEntries.push({ kind: "article", article: parsed });
      } else if (child.tag in HIERARCHY_TAG_MAP) {
        const spec = HIERARCHY_TAG_MAP[child.tag];
        const titleNode = findChild(child, spec.titleTag);
        const headingTitle = titleNode ? extractInlineText(titleNode).trim() : "";
        if (headingTitle) {
          headings.push({
            level: spec.level,
            num: child.attr?.Num ?? null,
            title: headingTitle,
            provision: "suppl",
          });
        }
        const nextPath = headingTitle ? [fullLabel, headingTitle] : [fullLabel];
        const beforeLen = supplArticles.length;
        walkContainer(child, "suppl", nextPath, supplArticles);
        for (let i = beforeLen; i < supplArticles.length; i++) {
          supplEntries.push({ kind: "article", article: supplArticles[i] });
        }
      }
    }

    supplSections.push({
      label: fullLabel,
      amendLawNum,
      directParagraphs,
      articles: supplArticles,
      entries: supplEntries,
    });
  }

  for (const appdx of findChildren(lawBody, "AppdxTable")) {
    const titleNode = findChild(appdx, "AppdxTableTitle");
    const title = titleNode ? extractInlineText(titleNode).trim() : "別表";
    const parts: string[] = [];
    for (const child of getChildren(appdx)) {
      if (!isAstElement(child)) continue;
      if (child.tag === "TableStruct") {
        const tbl = renderTableStruct(child);
        if (tbl) parts.push(tbl);
      } else if (child.tag === "Table") {
        const tbl = renderTableNode(child);
        if (tbl) parts.push(tbl);
      } else if (child.tag === "Remarks") {
        const rem = renderRemarks(child);
        if (rem) parts.push(rem);
      }
    }
    if (parts.length > 0) {
      appdxTables.push({ title, markdown: `## ${title}\n\n${parts.join("\n\n")}` });
    }
  }

  return {
    law,
    enactStatement,
    preamble,
    mainDirectParagraphs,
    headings,
    articles,
    supplSections,
    appdxTables,
  };
}

export function extractToc(lawData: EgovLawDataResponse): LawToc {
  const parsed = parseLawStructure(lawData);
  const tocArticles: TocArticleEntry[] = parsed.articles.map((a) => ({
    num: a.num,
    title: a.title,
    caption: a.caption,
    provision: a.provision,
    path: a.path,
  }));

  const mainArticles = tocArticles.filter((a) => a.provision === "main").length;
  const supplArticles = tocArticles.length - mainArticles;

  return {
    law: parsed.law,
    totalArticles: tocArticles.length,
    mainArticles,
    supplArticles,
    headings: parsed.headings,
    articles: tocArticles,
  };
}

export const TOC_AUTO_CHAPTERS_THRESHOLD = 80;
export const TOC_DEFAULT_LIMIT = 80;
export const TOC_MAX_LIMIT = 200;
const TOC_CHAPTERS_TARGET_BODY_CHARS = 3500;

function normalizeSpace(text: string): string {
  return text.replace(/[\s\u3000]+/g, " ").trim();
}

function normalizeForSearch(text: string): string {
  return normalizeSpace(
    text.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0)),
  ).toLowerCase();
}

function formatSingleArticleNum(rawNum: string): string | null {
  const trimmed = rawNum.trim();
  if (!trimmed) return null;
  const parts = trimmed.split("_");
  if (parts.every((p) => /^\d+$/.test(p))) {
    return parts.length === 1 ? `第${parts[0]}条` : `第${parts[0]}条の${parts.slice(1).join("の")}`;
  }
  return null;
}

export function formatCompactArticleNum(
  num: string,
  fallbackTitle: string,
  provision: "main" | "suppl" = "main",
): string {
  const prefix = provision === "suppl" ? "附則" : "";
  const trimmed = num.trim().replace(/[０-９＿：]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));

  if (trimmed.includes(":") && trimmed.indexOf(":") === trimmed.lastIndexOf(":")) {
    const [startRaw, endRaw] = trimmed.split(":");
    const startLabel = formatSingleArticleNum(startRaw);
    const endLabel = formatSingleArticleNum(endRaw);
    if (startLabel && endLabel) {
      return `${prefix}${startLabel}〜${endLabel}`;
    }
  }

  const single = formatSingleArticleNum(trimmed);
  if (single) {
    return `${prefix}${single}`;
  }

  const fallback = normalizeSpace(fallbackTitle);
  if (!fallback) return prefix ? `${prefix}条` : "";
  if (provision === "suppl" && !fallback.startsWith("附則")) {
    return `附則${fallback}`;
  }
  return fallback;
}

export function formatArticleRange(first: TocArticleEntry, last: TocArticleEntry): string {
  const startNum = first.num.includes(":") ? first.num.split(":")[0] : first.num;
  const endNum = last.num.includes(":") ? last.num.split(":")[1] : last.num;

  const start = formatCompactArticleNum(startNum, first.title, first.provision);
  const end = formatCompactArticleNum(endNum, last.title, last.provision);

  if (start === end) return start;
  if (first.provision === "suppl" && last.provision === "suppl" && end.startsWith("附則")) {
    return `${start}〜${end.slice(2)}`;
  }
  return `${start}〜${end}`;
}

function articleMatchesQuery(article: TocArticleEntry, normQuery: string): boolean {
  if (article.caption && normalizeForSearch(article.caption).includes(normQuery)) return true;
  if (article.title && normalizeForSearch(article.title).includes(normQuery)) return true;
  if (article.num && normalizeForSearch(article.num).includes(normQuery)) return true;
  const compactNum = formatCompactArticleNum(article.num, article.title, article.provision);
  if (normalizeForSearch(compactNum).includes(normQuery)) return true;
  if (article.path.length > 0) {
    for (const seg of article.path) {
      if (normalizeForSearch(seg).includes(normQuery)) return true;
    }
    if (normalizeForSearch(article.path.join(" > ")).includes(normQuery)) return true;
  }
  return false;
}

function buildSectionSummaries(articles: TocArticleEntry[]): TocSectionSummary[] {
  const summaries: TocSectionSummary[] = [];
  for (const article of articles) {
    const normPath = article.path.map(normalizeSpace).filter(Boolean);
    const key = `${article.provision}:${normPath.join("\0")}`;
    const prev = summaries[summaries.length - 1];
    const prevKey = prev ? `${prev.provision}:${prev.path.join("\0")}` : null;
    if (prev && prevKey === key) {
      const endNum = article.num.includes(":") ? article.num.split(":")[1] : article.num;
      prev.lastArticle = formatCompactArticleNum(endNum, article.title, article.provision);
      prev.articleCount += 1;
    } else {
      const startNum = article.num.includes(":") ? article.num.split(":")[0] : article.num;
      const endNum = article.num.includes(":") ? article.num.split(":")[1] : article.num;
      summaries.push({
        path: normPath,
        firstArticle: formatCompactArticleNum(startNum, article.title, article.provision),
        lastArticle: formatCompactArticleNum(endNum, article.title, article.provision),
        articleCount: 1,
        provision: article.provision,
      });
    }
  }
  return summaries;
}

export function buildTocView(toc: LawToc, options: TocViewOptions = {}): LawTocView {
  const query = options.query?.trim() || null;
  const depth = options.depth ?? "auto";
  const offset = Math.max(0, Math.trunc(options.offset ?? 0));
  const limit = Math.max(
    1,
    Math.min(TOC_MAX_LIMIT, Math.trunc(options.limit ?? TOC_DEFAULT_LIMIT)),
  );

  const mode: "chapters" | "articles" =
    depth === "chapters"
      ? "chapters"
      : depth === "articles"
        ? "articles"
        : !query && toc.totalArticles > TOC_AUTO_CHAPTERS_THRESHOLD
          ? "chapters"
          : "articles";

  const allMatchedArticles = query
    ? toc.articles.filter((a) => articleMatchesQuery(a, normalizeForSearch(query)))
    : toc.articles;

  const sections = buildSectionSummaries(allMatchedArticles);

  if (mode === "chapters") {
    return {
      law: toc.law,
      totalArticles: toc.totalArticles,
      mainArticles: toc.mainArticles,
      supplArticles: toc.supplArticles,
      mode,
      query,
      matchedArticles: allMatchedArticles.length,
      offset: 0,
      limit,
      nextOffset: null,
      headings: toc.headings,
      sections,
      articles: [],
      allMatchedArticles,
    };
  }

  const pageArticles = allMatchedArticles.slice(offset, offset + limit);
  const nextOffset =
    offset + pageArticles.length < allMatchedArticles.length ? offset + pageArticles.length : null;

  return {
    law: toc.law,
    totalArticles: toc.totalArticles,
    mainArticles: toc.mainArticles,
    supplArticles: toc.supplArticles,
    mode,
    query,
    matchedArticles: allMatchedArticles.length,
    offset,
    limit,
    nextOffset,
    headings: toc.headings,
    sections,
    articles: pageArticles,
    allMatchedArticles,
  };
}

interface StructureTreeNode {
  title: string;
  first: TocArticleEntry;
  last: TocArticleEntry;
  children: Map<string, StructureTreeNode>;
}

function buildStructureTree(
  articles: TocArticleEntry[],
  maxDepth: number,
): Map<string, StructureTreeNode> {
  const root = new Map<string, StructureTreeNode>();
  for (const article of articles) {
    const segments = article.path.map(normalizeSpace).filter(Boolean).slice(0, maxDepth);
    let levelMap = root;
    for (const seg of segments) {
      let node = levelMap.get(seg);
      if (!node) {
        node = { title: seg, first: article, last: article, children: new Map() };
        levelMap.set(seg, node);
      } else {
        node.last = article;
      }
      levelMap = node.children;
    }
  }
  return root;
}

function renderStructureTreeLines(
  nodes: Map<string, StructureTreeNode>,
  depth: number,
  out: string[],
): void {
  for (const node of nodes.values()) {
    const range = formatArticleRange(node.first, node.last);
    if (depth === 0) {
      out.push(`## ${node.title} (${range})`);
    } else {
      out.push(`${"  ".repeat(depth - 1)}- ${node.title} (${range})`);
    }
    if (node.children.size > 0) {
      renderStructureTreeLines(node.children, depth + 1, out);
    }
  }
}

export function renderTocViewMarkdown(view: LawTocView): string {
  const lines: string[] = [];
  const metaParts = [`本則 ${view.mainArticles}条 / 附則 ${view.supplArticles}条`];
  if (view.law.enforcementDate) metaParts.push(`施行: ${view.law.enforcementDate}`);
  if (view.query) metaParts.push(`絞込: "${view.query}" (${view.matchedArticles}件)`);

  if (view.mode === "chapters") {
    lines.push(`# ${view.law.title} (\`${view.law.lawId}\`) 目次（章節構成）`);
    lines.push(`${metaParts.join(" | ")}（計${view.totalArticles}条）`);
    lines.push("");

    const mainArticles = view.allMatchedArticles.filter((a) => a.provision === "main");
    const supplArticles = view.allMatchedArticles.filter((a) => a.provision === "suppl");

    if (mainArticles.length === 0 && supplArticles.length === 0) {
      lines.push(
        view.query
          ? `該当する章・節はありません（query: "${view.query}"）。別の語句を試してください。`
          : "条文が見つかりませんでした。",
      );
      return lines.join("\n") + "\n";
    }

    if (mainArticles.length > 0) {
      let mainRendered = "";
      for (const maxDepth of [4, 3, 2, 1]) {
        const tree = buildStructureTree(mainArticles, maxDepth);
        if (tree.size === 0) {
          mainRendered = `- 本則 (${formatArticleRange(mainArticles[0], mainArticles[mainArticles.length - 1])}・${mainArticles.length}条)`;
          break;
        }
        const treeLines: string[] = [];
        renderStructureTreeLines(tree, 0, treeLines);
        mainRendered = treeLines.join("\n");
        if (mainRendered.length <= TOC_CHAPTERS_TARGET_BODY_CHARS) {
          break;
        }
      }
      lines.push(mainRendered);
    }

    if (supplArticles.length > 0) {
      const supplGroups = new Map<string, { first: TocArticleEntry; last: TocArticleEntry; count: number }>();
      for (const a of supplArticles) {
        const label = normalizeSpace(a.path[0] ?? "附則");
        const existing = supplGroups.get(label);
        if (existing) {
          existing.last = a;
          existing.count += 1;
        } else {
          supplGroups.set(label, { first: a, last: a, count: 1 });
        }
      }
      if (supplGroups.size <= 3) {
        for (const [label, g] of supplGroups.entries()) {
          lines.push(`## ${label} (${formatArticleRange(g.first, g.last)})`);
        }
      } else {
        lines.push(`## 附則（${supplGroups.size}改正・計${supplArticles.length}条）`);
      }
    }

    lines.push("");
    lines.push(
      `> 条文一覧は query で絞込（例: query="不法行為"）または depth="articles" + offset/limit を指定してください。`,
    );
    return lines.join("\n") + "\n";
  }

  // mode === "articles"
  if (view.articles.length > 0 && (view.offset > 0 || view.nextOffset !== null)) {
    const startIdx = view.offset + 1;
    const endIdx = view.offset + view.articles.length;
    metaParts.push(`${startIdx}-${endIdx}/${view.matchedArticles}条`);
  }

  lines.push(`# ${view.law.title} (\`${view.law.lawId}\`) 目次`);
  lines.push(metaParts.join(" | "));

  if (view.articles.length === 0) {
    lines.push("");
    lines.push(
      view.query
        ? `該当する条文・見出しはありません（query: "${view.query}"）。別の語句や depth="chapters" を試してください。`
        : `指定範囲に条文はありません（全${view.matchedArticles}条）。`,
    );
    return lines.join("\n") + "\n";
  }

  let lastPath = "";
  for (const article of view.articles) {
    const pathKey = article.path.map(normalizeSpace).filter(Boolean).join(" > ");
    if (pathKey && pathKey !== lastPath) {
      lines.push("");
      lines.push(`## ${pathKey}`);
      lastPath = pathKey;
    } else if (!pathKey && lastPath === "" && lines.length === 2) {
      lines.push("");
    }
    const label = formatCompactArticleNum(article.num, article.title, article.provision);
    const caption = article.caption
      ? article.caption.startsWith("（") || article.caption.startsWith("(")
        ? article.caption
        : `（${article.caption}）`
      : "";
    lines.push(`- ${label}${caption}`);
  }

  if (view.nextOffset !== null) {
    lines.push("");
    lines.push(`> 続きあり: offset=${view.nextOffset}（全${view.matchedArticles}条）`);
  }

  return lines.join("\n") + "\n";
}

export function renderTocMarkdown(toc: LawToc): string {
  const lines: string[] = [];
  lines.push(`# ${toc.law.title}（目次）`);
  lines.push("");
  lines.push(`- **法令番号**: ${toc.law.lawNum}`);
  lines.push(`- **法令ID**: \`${toc.law.lawId}\``);
  if (toc.law.category) lines.push(`- **分類**: ${toc.law.category}`);
  if (toc.law.enforcementDate) lines.push(`- **施行日**: ${toc.law.enforcementDate}`);
  lines.push(`- **条文数**: 本則 ${toc.mainArticles} 条 / 附則 ${toc.supplArticles} 条`);
  lines.push(`- **出典**: ${toc.law.sourceUrl}`);
  lines.push("");

  let lastPath = "";
  for (const article of toc.articles) {
    const pathKey = article.path.join(" > ");
    if (pathKey && pathKey !== lastPath) {
      lines.push(`## ${pathKey}`);
      lines.push("");
      lastPath = pathKey;
    }
    const label = article.caption ? `${article.title}${article.caption}` : article.title;
    lines.push(`- \`${article.num}\` ${label}`);
  }

  return lines.join("\n");
}

// --- Flexible Japanese article number / selector parser ---

const KANJI_DIGITS: Record<string, number> = {
  "〇": 0,
  "零": 0,
  "一": 1,
  "二": 2,
  "三": 3,
  "四": 4,
  "五": 5,
  "六": 6,
  "七": 7,
  "八": 8,
  "九": 9,
};

const KANJI_UNITS: Record<string, number> = {
  "十": 10,
  "百": 100,
  "千": 1000,
};

function toHalfWidthDigitsAndSymbols(input: string): string {
  return input
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[＿]/g, "_")
    .replace(/．/g, ".")
    .replace(/[－−ー‐―–—]/g, "-")
    .replace(/[，、]/g, ",")
    .replace(/[：]/g, ":")
    .replace(/\u3000/g, " ");
}

/**
 * Parses an integer written in Arabic digits or Japanese Kanji numerals (e.g. "14", "十四", "七百九").
 */
export function parseJapaneseNumber(raw: string): number | null {
  const s = toHalfWidthDigitsAndSymbols(raw).trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) {
    return Number.parseInt(s, 10);
  }

  // Pure positional kanji digits like "二〇" (without 十/百/千)
  const chars = [...s];
  if (!chars.every((ch) => ch in KANJI_DIGITS || ch in KANJI_UNITS)) {
    return null;
  }

  const hasUnit = chars.some((ch) => ch in KANJI_UNITS);
  if (!hasUnit) {
    let val = 0;
    for (const ch of chars) {
      val = val * 10 + KANJI_DIGITS[ch];
    }
    return val;
  }

  let total = 0;
  let current = 0;
  for (const ch of chars) {
    if (ch in KANJI_DIGITS) {
      current = current * 10 + KANJI_DIGITS[ch];
    } else if (ch in KANJI_UNITS) {
      const unit = KANJI_UNITS[ch];
      const factor = current === 0 ? 1 : current;
      total += factor * unit;
      current = 0;
    }
  }
  total += current;
  return total;
}

export type ArticleSelectorSpec =
  | { kind: "exact"; num: string; provision: "main" | "suppl" | "auto" }
  | {
      kind: "range";
      start: number;
      end: number;
      startNum?: string;
      endNum?: string;
      provision: "main" | "suppl";
    }
  | { kind: "ambiguous_dash"; a: number; b: number; provision: "main" | "suppl" | "auto" };

const ARTICLE_NUM_RE = /^\d+(?:_\d+)*$/;

function parseArticleTuple(num: string): number[] | null {
  if (!ARTICLE_NUM_RE.test(num)) return null;
  return num.split("_").map((part) => Number.parseInt(part, 10));
}

function compareArticleTuples(a: readonly number[], b: readonly number[]): number {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av - bv;
  }
  return 0;
}

function normalizeJapaneseArticleToken(token: string): string | null {
  let s = toHalfWidthDigitsAndSymbols(token).trim();
  if (!s) return null;

  // Strip optional leading "第" and trailing "条"
  s = s.replace(/^第/, "");
  // Handle "6条の2", "六条の二", "6条の2の3", "6の2"
  s = s.replace(/ノ/g, "の").replace(/条の/g, "_");
  s = s.replace(/条$/, "");
  s = s.replace(/の/g, "_");

  if (s.includes("_")) {
    const parts = s.split("_").map((p) => parseJapaneseNumber(p));
    if (parts.some((p) => p === null)) return null;
    return parts.join("_");
  }

  const n = parseJapaneseNumber(s);
  if (n !== null) return String(n);
  return null;
}

export function parseArticleSelector(rawSelector: string): ArticleSelectorSpec[] {
  const cleaned = toHalfWidthDigitsAndSymbols(rawSelector).trim();
  if (!cleaned) return [];

  const tokens = cleaned
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  const specs: ArticleSelectorSpec[] = [];

  for (const rawToken of tokens) {
    let token = rawToken;
    let provision: "main" | "suppl" | "auto" = "auto";

    if (/^(suppl:|附則\s*)/i.test(token)) {
      provision = "suppl";
      token = token.replace(/^(suppl:|附則\s*)/i, "").trim();
    } else if (/^(main:|本則\s*)/i.test(token)) {
      provision = "main";
      token = token.replace(/^(main:|本則\s*)/i, "").trim();
    }

    // Explicit range with ".." or Japanese/ASCII tilde/wave dash (e.g. "1..5", "第1条〜第5条", "1~5")
    if (token.includes("..") || /[〜～~]/.test(token)) {
      const rangeParts = token.split(/\.\.|[〜～~]/);
      if (rangeParts.length === 2) {
        const leftRaw = rangeParts[0];
        let rightRaw = rangeParts[1].trim();
        if (provision === "suppl") {
          rightRaw = rightRaw.replace(/^(?:suppl:|附則\s*)/i, "").trim();
        } else if (provision === "main") {
          rightRaw = rightRaw.replace(/^(?:main:|本則\s*)/i, "").trim();
        }
        const leftNorm = normalizeJapaneseArticleToken(leftRaw);
        const rightNorm = normalizeJapaneseArticleToken(rightRaw);
        if (leftNorm && rightNorm && ARTICLE_NUM_RE.test(leftNorm) && ARTICLE_NUM_RE.test(rightNorm)) {
          const leftTuple = parseArticleTuple(leftNorm)!;
          const rightTuple = parseArticleTuple(rightNorm)!;
          const swapped = compareArticleTuples(leftTuple, rightTuple) > 0;
          const startNum = swapped ? rightNorm : leftNorm;
          const endNum = swapped ? leftNorm : rightNorm;
          const start = swapped ? rightTuple[0] : leftTuple[0];
          const end = swapped ? leftTuple[0] : rightTuple[0];
          const hasSubArticle = startNum.includes("_") || endNum.includes("_");
          specs.push({
            kind: "range",
            start,
            end,
            ...(hasSubArticle ? { startNum, endNum } : {}),
            provision: provision === "suppl" ? "suppl" : "main",
          });
          continue;
        }
      }
    }

    // Dash-separated tokens: could be sub-article ("6-2", "6-2-3") or range ("1-5")
    if (token.includes("-") && !token.includes("_") && !token.includes("の")) {
      const parts = token.split("-").map((p) => p.trim());
      if (parts.length === 2) {
        const aNorm = normalizeJapaneseArticleToken(parts[0]);
        const bNorm = normalizeJapaneseArticleToken(parts[1]);
        if (aNorm && bNorm && /^\d+$/.test(aNorm) && /^\d+$/.test(bNorm)) {
          const a = Number.parseInt(aNorm, 10);
          const b = Number.parseInt(bNorm, 10);
          if (a > b) {
            // e.g. "6-2" -> sub-article 6_2
            specs.push({ kind: "exact", num: `${a}_${b}`, provision });
          } else {
            // e.g. "1-5" (range) or "2-2" (could be 2_2 if present)
            specs.push({ kind: "ambiguous_dash", a, b, provision });
          }
          continue;
        }
      } else if (parts.length > 2) {
        const nums = parts.map((p) => normalizeJapaneseArticleToken(p));
        if (nums.every((n): n is string => n !== null && /^\d+$/.test(n))) {
          specs.push({ kind: "exact", num: nums.join("_"), provision });
          continue;
        }
      }
    }

    const normalized = normalizeJapaneseArticleToken(token);
    if (normalized) {
      specs.push({ kind: "exact", num: normalized, provision });
    }
  }

  return specs;
}

function getBaseArticleNumber(num: string): number | null {
  const match = /^(\d+)/.exec(num);
  return match ? Number.parseInt(match[1], 10) : null;
}

function parseArticleNumRange(num: string): { start: number[]; end: number[] } | null {
  const trimmed = num.trim();
  if (!trimmed) return null;
  const colonIdx = trimmed.indexOf(":");
  if (colonIdx !== -1) {
    if (colonIdx !== trimmed.lastIndexOf(":")) return null;
    const start = parseArticleTuple(trimmed.slice(0, colonIdx).trim());
    const end = parseArticleTuple(trimmed.slice(colonIdx + 1).trim());
    if (!start || !end) return null;
    return compareArticleTuples(start, end) <= 0
      ? { start, end }
      : { start: end, end: start };
  }
  const single = parseArticleTuple(trimmed);
  return single ? { start: single, end: single } : null;
}

function articleNumMatchesExact(articleNum: string, targetNum: string): boolean {
  if (articleNum === targetNum) return true;
  // Handle deleted article ranges in e-Gov XML like Num="10:15" or Num="10_2:10_5"
  if (articleNum.includes(":")) {
    const range = parseArticleNumRange(articleNum);
    const target = parseArticleTuple(targetNum);
    if (range && target) {
      return (
        compareArticleTuples(target, range.start) >= 0 &&
        compareArticleTuples(target, range.end) <= 0
      );
    }
  }
  return false;
}

export function findArticles(lawData: EgovLawDataResponse, selector: string): ParsedArticle[] {
  const specs = parseArticleSelector(selector);
  if (specs.length === 0) return [];

  const parsed = parseLawStructure(lawData);
  const mainArticles = parsed.articles.filter((a) => a.provision === "main");
  const supplArticles = parsed.articles.filter((a) => a.provision === "suppl");

  const results: ParsedArticle[] = [];
  const seen = new Set<string>();

  const pushUnique = (article: ParsedArticle) => {
    const key = `${article.provision}:${article.num}:${article.path.join("/")}`;
    if (!seen.has(key)) {
      seen.add(key);
      results.push(article);
    }
  };

  for (const spec of specs) {
    if (spec.kind === "exact") {
      if (spec.provision === "suppl") {
        for (const a of supplArticles) {
          if (articleNumMatchesExact(a.num, spec.num)) pushUnique(a);
        }
      } else {
        const matchedMain = mainArticles.filter((a) => articleNumMatchesExact(a.num, spec.num));
        if (matchedMain.length > 0) {
          for (const a of matchedMain) pushUnique(a);
        } else if (spec.provision === "auto") {
          for (const a of supplArticles) {
            if (articleNumMatchesExact(a.num, spec.num)) pushUnique(a);
          }
        }
      }
    } else if (spec.kind === "range") {
      const pool = spec.provision === "suppl" ? supplArticles : mainArticles;
      const startTuple = spec.startNum?.includes("_") ? parseArticleTuple(spec.startNum) : null;
      const endTuple = spec.endNum?.includes("_") ? parseArticleTuple(spec.endNum) : null;
      for (const a of pool) {
        const range = parseArticleNumRange(a.num);
        if (range) {
          const meetsStart = startTuple
            ? compareArticleTuples(range.end, startTuple) >= 0
            : range.end[0] >= spec.start;
          const meetsEnd = endTuple
            ? compareArticleTuples(range.start, endTuple) <= 0
            : range.start[0] <= spec.end;
          if (meetsStart && meetsEnd) {
            pushUnique(a);
          }
          continue;
        }
        if (a.num.includes(":")) continue;
        const base = getBaseArticleNumber(a.num);
        if (base !== null && base >= spec.start && base <= spec.end) {
          pushUnique(a);
        }
      }
    } else if (spec.kind === "ambiguous_dash") {
      const pool = spec.provision === "suppl" ? supplArticles : mainArticles;
      // If a === b (e.g. "2-2"), prefer sub-article "2_2" if it exists; otherwise treat as range.
      if (spec.a === spec.b) {
        const subMatch = pool.filter((a) => articleNumMatchesExact(a.num, `${spec.a}_${spec.b}`));
        if (subMatch.length > 0) {
          for (const a of subMatch) pushUnique(a);
          continue;
        }
      }
      // For a < b (e.g. "1-5"), treat as inclusive range of articles in main provision.
      const rangeMatches = pool.filter((a) => {
        const range = parseArticleNumRange(a.num);
        if (range) {
          return range.end[0] >= spec.a && range.start[0] <= spec.b;
        }
        if (a.num.includes(":")) return false;
        const base = getBaseArticleNumber(a.num);
        return base !== null && base >= spec.a && base <= spec.b;
      });
      if (rangeMatches.length > 0) {
        for (const a of rangeMatches) pushUnique(a);
      } else {
        // Fallback to sub-article a_b if no range matched
        for (const a of pool) {
          if (articleNumMatchesExact(a.num, `${spec.a}_${spec.b}`)) pushUnique(a);
        }
      }
    }
  }

  return results;
}

export interface RenderLawMarkdownOptions {
  offset?: number;
  limit?: number;
  maxChars?: number;
  includeSuppl?: boolean;
}

export interface RenderedLawMarkdown {
  markdown: string;
  totalArticles: number;
  returnedArticles: number;
  offset: number;
  limit: number | null;
  nextOffset: number | null;
  truncated: boolean;
}

export function renderLawMarkdown(
  lawData: EgovLawDataResponse,
  options: RenderLawMarkdownOptions = {},
): RenderedLawMarkdown {
  const parsed = parseLawStructure(lawData);
  const includeSuppl = options.includeSuppl ?? true;

  const targetArticles = includeSuppl
    ? parsed.articles
    : parsed.articles.filter((a) => a.provision === "main");

  const totalArticles = targetArticles.length;
  const offset = Math.max(0, Math.trunc(options.offset ?? 0));
  const limit =
    options.limit !== undefined && Number.isFinite(options.limit) && options.limit > 0
      ? Math.trunc(options.limit)
      : null;

  const slice =
    limit !== null ? targetArticles.slice(offset, offset + limit) : targetArticles.slice(offset);
  const nextOffset = offset + slice.length < totalArticles ? offset + slice.length : null;

  const lines: string[] = [];
  lines.push(`# ${parsed.law.title}`);
  lines.push("");
  lines.push(`- **法令番号**: ${parsed.law.lawNum}`);
  lines.push(`- **法令ID**: \`${parsed.law.lawId}\``);
  if (parsed.law.category) lines.push(`- **分類**: ${parsed.law.category}`);
  if (parsed.law.enforcementDate) lines.push(`- **施行日**: ${parsed.law.enforcementDate}`);
  if (parsed.law.updated) lines.push(`- **更新日**: ${parsed.law.updated}`);
  lines.push(`- **出典**: ${parsed.law.sourceUrl}`);

  if (limit !== null || offset > 0) {
    const startIdx = slice.length > 0 ? offset + 1 : 0;
    const endIdx = offset + slice.length;
    lines.push(`- **表示範囲**: ${startIdx}〜${endIdx} / 全 ${totalArticles} 条`);
  }

  lines.push("");

  if (offset === 0) {
    if (parsed.enactStatement) {
      lines.push(parsed.enactStatement);
      lines.push("");
    }
    if (parsed.preamble) {
      lines.push("## 前文");
      lines.push("");
      lines.push(parsed.preamble);
      lines.push("");
    }
    if (parsed.mainDirectParagraphs.length > 0) {
      for (const paragraph of parsed.mainDirectParagraphs) {
        lines.push(paragraph);
        lines.push("");
      }
    }
  }

  interface SupplArticleRenderInfo {
    sectionIndex: number;
    isFirst: boolean;
    leadingParagraphs: string[];
    trailingParagraphs: string[];
  }
  const supplArticleInfo = new WeakMap<ParsedArticle, SupplArticleRenderInfo>();
  if (includeSuppl) {
    for (let sIdx = 0; sIdx < parsed.supplSections.length; sIdx++) {
      const sec = parsed.supplSections[sIdx];
      if (sec.articles.length === 0) continue;
      let pendingLeading: string[] = [];
      let lastArticleInfo: SupplArticleRenderInfo | null = null;
      for (const entry of sec.entries) {
        if (entry.kind === "paragraph") {
          if (lastArticleInfo === null) {
            pendingLeading.push(entry.markdown);
          } else {
            lastArticleInfo.trailingParagraphs.push(entry.markdown);
          }
        } else {
          const info: SupplArticleRenderInfo = {
            sectionIndex: sIdx,
            isFirst: lastArticleInfo === null,
            leadingParagraphs: pendingLeading,
            trailingParagraphs: [],
          };
          pendingLeading = [];
          supplArticleInfo.set(entry.article, info);
          lastArticleInfo = info;
        }
      }
    }
  }

  let nextParaOnlySupplIdx = 0;
  if (includeSuppl) {
    const firstSupplInSlice = slice.find((a) => a.provision === "suppl");
    if (firstSupplInSlice) {
      const info = supplArticleInfo.get(firstSupplInSlice);
      if (info) {
        if (info.isFirst) {
          let prevWithArticles = -1;
          for (let i = info.sectionIndex - 1; i >= 0; i--) {
            if (parsed.supplSections[i].articles.length > 0) {
              prevWithArticles = i;
              break;
            }
          }
          nextParaOnlySupplIdx = prevWithArticles + 1;
        } else {
          nextParaOnlySupplIdx = info.sectionIndex + 1;
        }
      }
    }
  }

  let lastHeadingKey = "";
  const emitParaOnlySupplSections = (fromIdx: number, toExclusive: number) => {
    for (let i = fromIdx; i < toExclusive; i++) {
      const sec = parsed.supplSections[i];
      if (!sec || sec.articles.length > 0 || sec.directParagraphs.length === 0) continue;
      lines.push(`## ${sec.label}`);
      lines.push("");
      for (const paragraph of sec.directParagraphs) {
        lines.push(paragraph);
        lines.push("");
      }
      lastHeadingKey = `suppl:${i}:${sec.label}`;
    }
  };

  for (const article of slice) {
    const supplInfo = includeSuppl ? supplArticleInfo.get(article) : undefined;
    if (supplInfo) {
      if (supplInfo.isFirst) {
        if (nextParaOnlySupplIdx < supplInfo.sectionIndex) {
          emitParaOnlySupplSections(nextParaOnlySupplIdx, supplInfo.sectionIndex);
        }
        nextParaOnlySupplIdx = Math.max(nextParaOnlySupplIdx, supplInfo.sectionIndex + 1);
      }
      const sec = parsed.supplSections[supplInfo.sectionIndex];
      if (sec && supplInfo.leadingParagraphs.length > 0) {
        const secHeadingKey = `suppl:${supplInfo.sectionIndex}:${sec.label}`;
        if (secHeadingKey !== lastHeadingKey) {
          lines.push(`## ${sec.label}`);
          lines.push("");
          lastHeadingKey = secHeadingKey;
        }
        for (const paragraph of supplInfo.leadingParagraphs) {
          lines.push(paragraph);
          lines.push("");
        }
      }
    }

    const pathKey = article.path.join(" > ");
    const headingKey = supplInfo
      ? `suppl:${supplInfo.sectionIndex}:${pathKey}`
      : `main:${pathKey}`;
    if (pathKey && headingKey !== lastHeadingKey) {
      lines.push(`## ${pathKey}`);
      lines.push("");
      lastHeadingKey = headingKey;
    }
    lines.push(article.markdown);
    lines.push("");

    if (supplInfo && supplInfo.trailingParagraphs.length > 0) {
      const sec = parsed.supplSections[supplInfo.sectionIndex];
      if (sec) {
        const secHeadingKey = `suppl:${supplInfo.sectionIndex}:${sec.label}`;
        if (secHeadingKey !== lastHeadingKey) {
          lines.push(`## ${sec.label}`);
          lines.push("");
          lastHeadingKey = secHeadingKey;
        }
        for (const paragraph of supplInfo.trailingParagraphs) {
          lines.push(paragraph);
          lines.push("");
        }
      }
    }
  }

  if (
    includeSuppl &&
    nextOffset === null &&
    (slice.length > 0 || (totalArticles === 0 && offset === 0))
  ) {
    emitParaOnlySupplSections(nextParaOnlySupplIdx, parsed.supplSections.length);
  }

  if (offset === 0 && limit === null && parsed.appdxTables.length > 0) {
    for (const appdx of parsed.appdxTables) {
      lines.push(appdx.markdown);
      lines.push("");
    }
  }

  if (nextOffset !== null) {
    lines.push(
      `> 続きがあります（全 ${totalArticles} 条）。\`offset=${nextOffset}\` で次の範囲を取得するか、\`get_law_article\` で特定条文を取得してください。`,
    );
  }

  let markdown = lines.join("\n").trim() + "\n";
  let truncated = false;

  if (options.maxChars && options.maxChars > 0 && markdown.length > options.maxChars) {
    truncated = true;
    const notice =
      totalArticles === 0
        ? `\n\n> [出力が ${options.maxChars} 文字を超えたため省略されました。この法令には条文（\`<Article>\`）がなく条文単位のページ分割や \`get_law_article\` は利用できないため、全文は出典 URL（${parsed.law.sourceUrl}）をご参照ください。]\n`
        : `\n\n> [出力が ${options.maxChars} 文字を超えたため省略されました。\`offset\` / \`limit\` を指定するか、\`get_law_toc\` と \`get_law_article\` で必要な条文だけ取得してください。]\n`;
    const budget = Math.max(200, options.maxChars - notice.length);
    markdown = markdown.slice(0, budget).trimEnd() + notice;
  }

  return {
    markdown,
    totalArticles,
    returnedArticles: slice.length,
    offset,
    limit,
    nextOffset,
    truncated,
  };
}

export function renderArticlesMarkdown(
  law: LawMetadata,
  articles: ParsedArticle[],
  selector: string,
): string {
  const lines: string[] = [];
  lines.push(`# ${law.title}（${selector}）`);
  lines.push("");
  lines.push(`- **法令番号**: ${law.lawNum}`);
  lines.push(`- **法令ID**: \`${law.lawId}\``);
  lines.push(`- **出典**: ${law.sourceUrl}`);
  lines.push("");

  let lastPath = "";
  for (const article of articles) {
    const pathKey = article.path.join(" > ");
    if (pathKey && pathKey !== lastPath) {
      lines.push(`## ${pathKey}`);
      lines.push("");
      lastPath = pathKey;
    }
    lines.push(article.markdown);
    lines.push("");
  }

  return lines.join("\n").trim() + "\n";
}
