import { describe, expect, it } from "vitest";
import {
  buildTocView,
  extractInlineText,
  extractToc,
  findArticles,
  parseArticleSelector,
  parseJapaneseNumber,
  renderLawMarkdown,
  renderTocMarkdown,
  renderTocViewMarkdown,
} from "../src/parser.ts";
import { SAMPLE_LARGE_CIVIL_CODE_DATA, SAMPLE_RYOKAN_LAW_DATA } from "./fixtures.ts";

describe("parseJapaneseNumber", () => {
  it("parses Arabic, full-width, and Kanji numerals", () => {
    expect(parseJapaneseNumber("1")).toBe(1);
    expect(parseJapaneseNumber("６")).toBe(6);
    expect(parseJapaneseNumber("一")).toBe(1);
    expect(parseJapaneseNumber("六")).toBe(6);
    expect(parseJapaneseNumber("十")).toBe(10);
    expect(parseJapaneseNumber("十四")).toBe(14);
    expect(parseJapaneseNumber("二十三")).toBe(23);
    expect(parseJapaneseNumber("百")).toBe(100);
    expect(parseJapaneseNumber("七百九")).toBe(709);
    expect(parseJapaneseNumber("千二百三十四")).toBe(1234);
    expect(parseJapaneseNumber("invalid")).toBeNull();
  });
});

describe("AST-to-Markdown rendering", () => {
  it("strips <Rt> furigana while keeping base text in <Ruby>", () => {
    const text = extractInlineText({
      tag: "Sentence",
      children: [
        "この法律は、",
        { tag: "Ruby", children: ["旅館業", { tag: "Rt", children: ["りょかんぎょう"] }] },
        "に関する。",
      ],
    });
    expect(text).toBe("この法律は、旅館業に関する。");
  });

  it("extracts compact TOC with chapters, sections, main and suppl articles", () => {
    const toc = extractToc(SAMPLE_RYOKAN_LAW_DATA);
    expect(toc.law.lawId).toBe("323AC0000000138");
    expect(toc.law.title).toBe("旅館業法");
    expect(toc.law.sourceUrl).toBe("https://laws.e-gov.go.jp/law/323AC0000000138");
    expect(toc.mainArticles).toBe(6);
    expect(toc.supplArticles).toBe(1);
    expect(toc.totalArticles).toBe(7);

    expect(toc.headings.map((h) => h.title)).toEqual([
      "第一章　総則",
      "第二章　営業の許可等",
      "第一節　宿泊者名簿",
      "附　則（令和五年法律第五十二号）",
    ]);

    const art6 = toc.articles.find((a) => a.num === "6");
    expect(art6).toEqual({
      num: "6",
      title: "第六条",
      caption: "（宿泊者名簿）",
      provision: "main",
      path: ["第二章　営業の許可等", "第一節　宿泊者名簿"],
    });

    const tocMd = renderTocMarkdown(toc);
    expect(tocMd).toContain("# 旅館業法（目次）");
    expect(tocMd).toContain("`6_2` 第六条の二（特例）");
  });

  it("renders Articles, Paragraphs, Items, Subitems, Columns, Tables, and SupplProvision cleanly", () => {
    const rendered = renderLawMarkdown(SAMPLE_RYOKAN_LAW_DATA);
    expect(rendered.markdown).toContain("# 旅館業法");
    expect(rendered.markdown).toContain("## 第一章　総則");
    expect(rendered.markdown).toContain("### 第一条（目的）");
    expect(rendered.markdown).toContain("この法律は、旅館業の業務の適正な運営を確保することを目的とする。");
    expect(rendered.markdown).not.toContain("りょかんぎょう");

    // Items, Subitem1, Columns, Paragraph 2
    expect(rendered.markdown).toContain("- **一** 旅館・ホテル営業");
    expect(rendered.markdown).toContain("  - **イ** 施設を設け宿泊料を受けて人を宿泊させる営業");
    expect(rendered.markdown).toContain("- **二** 簡易宿所営業　多数人で共用する施設");
    expect(rendered.markdown).toContain("**２**　この法律で「宿泊」とは、寝具を使用して施設を利用することをいう。");

    // Table rendering
    expect(rendered.markdown).toContain("**記載事項表**");
    expect(rendered.markdown).toContain("| 項目 | 内容 |");
    expect(rendered.markdown).toContain("| --- | --- |");
    expect(rendered.markdown).toContain("| 氏名 | 宿泊者の氏名 |");

    // SupplProvision
    expect(rendered.markdown).toContain("## 附　則（令和五年法律第五十二号）");
    expect(rendered.markdown).toContain("### 第一条（施行期日）");
  });

  it("paginates articles and enforces maxChars truncation with hints", () => {
    const page1 = renderLawMarkdown(SAMPLE_RYOKAN_LAW_DATA, { offset: 0, limit: 2 });
    expect(page1.returnedArticles).toBe(2);
    expect(page1.totalArticles).toBe(7);
    expect(page1.nextOffset).toBe(2);
    expect(page1.markdown).toContain("offset=2");

    const truncated = renderLawMarkdown(SAMPLE_RYOKAN_LAW_DATA, { maxChars: 260 });
    expect(truncated.truncated).toBe(true);
    expect(truncated.markdown).toContain("省略されました");
  });
});

describe("findArticles flexible selectors", () => {
  it("matches single articles in Arabic, Kanji, and prefixed Japanese forms", () => {
    expect(findArticles(SAMPLE_RYOKAN_LAW_DATA, "6").map((a) => a.num)).toEqual(["6"]);
    expect(findArticles(SAMPLE_RYOKAN_LAW_DATA, "第6条").map((a) => a.num)).toEqual(["6"]);
    expect(findArticles(SAMPLE_RYOKAN_LAW_DATA, "第六条").map((a) => a.num)).toEqual(["6"]);
    expect(findArticles(SAMPLE_RYOKAN_LAW_DATA, "第一条").map((a) => a.num)).toEqual(["1"]);
    expect(findArticles(SAMPLE_RYOKAN_LAW_DATA, "第十四条").map((a) => a.num)).toEqual(["14"]);
    expect(findArticles(SAMPLE_RYOKAN_LAW_DATA, "第七百九条").map((a) => a.num)).toEqual(["709"]);
  });

  it("matches sub-articles (6_2, 6-2, 第6条の2, 第六条の二)", () => {
    for (const sel of ["6_2", "6-2", "第6条の2", "第六条の二", "６＿２"]) {
      const found = findArticles(SAMPLE_RYOKAN_LAW_DATA, sel);
      expect(found.map((a) => a.num), `selector=${sel}`).toEqual(["6_2"]);
    }
  });

  it("matches ranges (1-6, 1..6) and comma lists (1,6,6_2) in main provision without pulling suppl Art 1", () => {
    const rangeDash = findArticles(SAMPLE_RYOKAN_LAW_DATA, "1-6");
    expect(rangeDash.map((a) => a.num)).toEqual(["1", "2", "6", "6_2"]);
    expect(rangeDash.every((a) => a.provision === "main")).toBe(true);

    const rangeDots = findArticles(SAMPLE_RYOKAN_LAW_DATA, "1..2");
    expect(rangeDots.map((a) => a.num)).toEqual(["1", "2"]);

    const comma = findArticles(SAMPLE_RYOKAN_LAW_DATA, "1, 6, 6_2");
    expect(comma.map((a) => a.num)).toEqual(["1", "6", "6_2"]);
  });

  it("explicitly targets SupplProvision articles with 附則 / suppl:", () => {
    const suppl1 = findArticles(SAMPLE_RYOKAN_LAW_DATA, "附則第1条");
    expect(suppl1).toHaveLength(1);
    expect(suppl1[0].provision).toBe("suppl");
    expect(suppl1[0].caption).toBe("（施行期日）");

    const suppl2 = findArticles(SAMPLE_RYOKAN_LAW_DATA, "suppl:1");
    expect(suppl2).toHaveLength(1);
    expect(suppl2[0].provision).toBe("suppl");
  });
});

describe("buildTocView and renderTocViewMarkdown", () => {
  it("switches large laws (>80 articles) to structure-only chapters mode in auto depth", () => {
    const toc = extractToc(SAMPLE_LARGE_CIVIL_CODE_DATA);
    expect(toc.totalArticles).toBeGreaterThan(80);

    const view = buildTocView(toc);
    expect(view.mode).toBe("chapters");
    expect(view.articles).toEqual([]);

    const md = renderTocViewMarkdown(view);
    expect(md.length).toBeLessThan(4000);
    expect(md).toContain("# 民法 (`129AC0000000089`) 目次（章節構成）");
    expect(md).toContain("## 第一編 総則 (第1条〜第174条)");
    expect(md).toContain("## 第三編 債権 (第399条〜第724条の2)");
    expect(md).toContain("- 第五章 不法行為 (第709条〜第724条の2)");
    expect(md).toContain("## 附則（5改正・計10条）");
    expect(md).toContain('query="不法行為"');
    expect(md).toContain('depth="articles"');
    // Does not dump individual articles in chapters mode
    expect(md).not.toContain("- 第709条（不法行為による損害賠償）");
  });

  it("filters large law TOC by query in auto mode and returns compact 1-line-per-article Markdown", () => {
    const toc = extractToc(SAMPLE_LARGE_CIVIL_CODE_DATA);
    const view = buildTocView(toc, { query: "不法行為" });
    expect(view.mode).toBe("articles");
    expect(view.matchedArticles).toBe(5);
    expect(view.articles.map((a) => a.num)).toEqual(["709", "710", "715", "724", "724_2"]);

    const md = renderTocViewMarkdown(view);
    expect(md).toContain("## 第三編 債権 > 第五章 不法行為");
    expect(md).toContain("- 第709条（不法行為による損害賠償）");
    expect(md).toContain("- 第724条の2（人の生命又は身体を害する不法行為による損害賠償請求権の消滅時効）");
    expect(md).not.toContain("- 第1条");
  });

  it("supports explicit depth=articles with offset/limit pagination and depth=chapters on small laws", () => {
    const largeToc = extractToc(SAMPLE_LARGE_CIVIL_CODE_DATA);
    const page = buildTocView(largeToc, { depth: "articles", offset: 10, limit: 15 });
    expect(page.mode).toBe("articles");
    expect(page.articles).toHaveLength(15);
    expect(page.nextOffset).toBe(25);
    const pageMd = renderTocViewMarkdown(page);
    expect(pageMd).toContain("offset=25");

    const smallToc = extractToc(SAMPLE_RYOKAN_LAW_DATA);
    const smallChapters = buildTocView(smallToc, { depth: "chapters" });
    expect(smallChapters.mode).toBe("chapters");
    const smallChaptersMd = renderTocViewMarkdown(smallChapters);
    expect(smallChaptersMd).toContain("## 第一章 総則 (第1条〜第2条)");
    expect(smallChaptersMd).toContain("- 第一節 宿泊者名簿 (第6条〜第709条)");
  });
});

describe("article ranges typed with a Japanese IME", () => {
  it("reads full-width dot ranges alongside numbered sub-articles", () => {
    const articles = findArticles(SAMPLE_RYOKAN_LAW_DATA, "第１条．．第２条、６＿２");
    expect(articles.map((a) => a.num)).toEqual(["1", "2", "6_2"]);
    expect(articles.every((a) => a.provision === "main")).toBe(true);
  });
});

it("understands katakana sub-article separators in older citations", () => {
  expect(parseArticleSelector("附則第六条ノ二ノ三")).toEqual([
    { kind: "exact", num: "6_2_3", provision: "suppl" },
  ]);
});

it("keeps interior and trailing zeros in positional article numbers", () => {
  expect(parseJapaneseNumber("一〇二")).toBe(102);
  expect(parseArticleSelector("第一〇二条,第二〇条")).toEqual([
    { kind: "exact", num: "102", provision: "auto" },
    { kind: "exact", num: "20", provision: "auto" },
  ]);
});

it("accepts wave dash and tilde article ranges formatted like TOC output", () => {
  expect(parseArticleSelector("第1条〜第2条")).toEqual([
    { kind: "range", start: 1, end: 2, provision: "main" },
  ]);
  expect(parseArticleSelector("第一条～第二条")).toEqual([
    { kind: "range", start: 1, end: 2, provision: "main" },
  ]);
  expect(parseArticleSelector("附則第1条~第3条")).toEqual([
    { kind: "range", start: 1, end: 3, provision: "suppl" },
  ]);
  const articles = findArticles(SAMPLE_RYOKAN_LAW_DATA, "第1条〜第2条");
  expect(articles.map((a) => a.num)).toEqual(["1", "2"]);

  const subRange = findArticles(SAMPLE_RYOKAN_LAW_DATA, "第1条〜第6条の2");
  expect(subRange.map((a) => a.num)).toEqual(["1", "2", "6", "6_2"]);

  const fromSub = findArticles(SAMPLE_RYOKAN_LAW_DATA, "第6条の2〜第709条");
  expect(fromSub.map((a) => a.num)).toEqual(["6_2", "14", "709"]);
});

it("matches e-Gov deleted article ranges accurately for both range selectors and branch numbers", () => {
  const lawWithDeletedRanges = {
    ...SAMPLE_RYOKAN_LAW_DATA,
    law_full_text: {
      tag: "Law",
      children: [
        {
          tag: "LawBody",
          children: [
            {
              tag: "MainProvision",
              children: [
                {
                  tag: "Article",
                  attr: { Num: "10" },
                  children: [
                    { tag: "ArticleTitle", children: ["第十条"] },
                    { tag: "Paragraph", attr: { Num: "1" }, children: [{ tag: "ParagraphSentence", children: [{ tag: "Sentence", children: ["第十条本文。"] }] }] },
                  ],
                },
                {
                  tag: "Article",
                  attr: { Num: "10_2:10_5" },
                  children: [
                    { tag: "ArticleTitle", children: ["第十条の二から第十条の五まで"] },
                    { tag: "Paragraph", attr: { Num: "1" }, children: [{ tag: "ParagraphSentence", children: [{ tag: "Sentence", children: ["削除"] }] }] },
                  ],
                },
                {
                  tag: "Article",
                  attr: { Num: "11:15" },
                  children: [
                    { tag: "ArticleTitle", children: ["第十一条から第十五条まで"] },
                    { tag: "Paragraph", attr: { Num: "1" }, children: [{ tag: "ParagraphSentence", children: [{ tag: "Sentence", children: ["削除"] }] }] },
                  ],
                },
                {
                  tag: "Article",
                  attr: { Num: "16" },
                  children: [
                    { tag: "ArticleTitle", children: ["第十六条"] },
                    { tag: "Paragraph", attr: { Num: "1" }, children: [{ tag: "ParagraphSentence", children: [{ tag: "Sentence", children: ["第十六条本文。"] }] }] },
                  ],
                },
                {
                  tag: "Article",
                  attr: { Num: "10:10_1:11" },
                  children: [
                    { tag: "ArticleTitle", children: ["不正な範囲"] },
                    { tag: "Paragraph", attr: { Num: "1" }, children: [{ tag: "ParagraphSentence", children: [{ tag: "Sentence", children: ["削除"] }] }] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  };

  expect(findArticles(lawWithDeletedRanges, "10").map((a) => a.num)).toEqual(["10"]);
  expect(findArticles(lawWithDeletedRanges, "10_3").map((a) => a.num)).toEqual(["10_2:10_5"]);
  expect(findArticles(lawWithDeletedRanges, "12").map((a) => a.num)).toEqual(["11:15"]);
  expect(findArticles(lawWithDeletedRanges, "12-14").map((a) => a.num)).toEqual(["11:15"]);
  expect(findArticles(lawWithDeletedRanges, "第12条〜第14条").map((a) => a.num)).toEqual(["11:15"]);
  expect(findArticles(lawWithDeletedRanges, "12..16").map((a) => a.num)).toEqual(["11:15", "16"]);
  expect(findArticles(lawWithDeletedRanges, "9..10").map((a) => a.num)).toEqual(["10", "10_2:10_5"]);
  expect(findArticles(lawWithDeletedRanges, "9-10").map((a) => a.num)).toEqual(["10", "10_2:10_5"]);
});

describe("direct Paragraph rendering in MainProvision and SupplProvision", () => {
  it("renders direct paragraphs in paragraph-only and mixed SupplProvision sections in statutory order", () => {
    const lawWithDirectSuppl = {
      ...SAMPLE_RYOKAN_LAW_DATA,
      law_full_text: {
        tag: "Law",
        children: [
          {
            tag: "LawBody",
            children: [
              {
                tag: "MainProvision",
                children: [
                  {
                    tag: "Article",
                    attr: { Num: "1" },
                    children: [
                      { tag: "ArticleTitle", children: ["第一条"] },
                      {
                        tag: "Paragraph",
                        attr: { Num: "1" },
                        children: [
                          { tag: "ParagraphSentence", children: [{ tag: "Sentence", children: ["本則第一条。"] }] },
                        ],
                      },
                    ],
                  },
                ],
              },
              {
                tag: "SupplProvision",
                attr: { AmendLawNum: "令和二年法律第一号" },
                children: [
                  { tag: "SupplProvisionLabel", children: ["附　則"] },
                  {
                    tag: "Paragraph",
                    attr: { Num: "1" },
                    children: [
                      { tag: "ParagraphNum", children: ["１"] },
                      {
                        tag: "ParagraphSentence",
                        children: [{ tag: "Sentence", children: ["令和二年改正は公布の日から施行する。"] }],
                      },
                    ],
                  },
                ],
              },
              {
                tag: "SupplProvision",
                attr: { AmendLawNum: "令和四年法律第二号" },
                children: [
                  { tag: "SupplProvisionLabel", children: ["附　則"] },
                  {
                    tag: "Paragraph",
                    attr: { Num: "1" },
                    children: [
                      { tag: "ParagraphSentence", children: [{ tag: "Sentence", children: ["令和四年附則の前置き項。"] }] },
                    ],
                  },
                  {
                    tag: "Article",
                    attr: { Num: "1" },
                    children: [
                      { tag: "ArticleTitle", children: ["第一条"] },
                      {
                        tag: "Paragraph",
                        attr: { Num: "1" },
                        children: [
                          { tag: "ParagraphSentence", children: [{ tag: "Sentence", children: ["令和四年附則第一条。"] }] },
                        ],
                      },
                    ],
                  },
                  {
                    tag: "Article",
                    attr: { Num: "2" },
                    children: [
                      { tag: "ArticleTitle", children: ["第二条"] },
                      {
                        tag: "Paragraph",
                        attr: { Num: "1" },
                        children: [
                          { tag: "ParagraphSentence", children: [{ tag: "Sentence", children: ["令和四年附則第二条。"] }] },
                        ],
                      },
                    ],
                  },
                ],
              },
              {
                tag: "SupplProvision",
                attr: { AmendLawNum: "令和六年法律第三号" },
                children: [
                  { tag: "SupplProvisionLabel", children: ["附　則"] },
                  {
                    tag: "Paragraph",
                    attr: { Num: "1" },
                    children: [
                      {
                        tag: "ParagraphSentence",
                        children: [{ tag: "Sentence", children: ["令和六年改正は政令で定める日から施行する。"] }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    };

    const full = renderLawMarkdown(lawWithDirectSuppl);
    expect(full.markdown).toContain("## 附　則（令和二年法律第一号）");
    expect(full.markdown).toContain("令和二年改正は公布の日から施行する。");
    expect(full.markdown).toContain("令和四年附則の前置き項。");
    expect(full.markdown).toContain("## 附　則（令和六年法律第三号）");
    expect(full.markdown).toContain("令和六年改正は政令で定める日から施行する。");
    // Exact statutory order preserved without duplicate headings
    const idx1 = full.markdown.indexOf("## 附　則（令和二年法律第一号）");
    const idx2 = full.markdown.indexOf("## 附　則（令和四年法律第二号）");
    const idx2Lead = full.markdown.indexOf("令和四年附則の前置き項。");
    const idx2Art1 = full.markdown.indexOf("令和四年附則第一条。");
    const idx3 = full.markdown.indexOf("## 附　則（令和六年法律第三号）");
    expect(idx1).toBeLessThan(idx2);
    expect(idx2).toBeLessThan(idx2Lead);
    expect(idx2Lead).toBeLessThan(idx2Art1);
    expect(idx2Art1).toBeLessThan(idx3);
    expect(full.markdown.match(/## 附　則（令和四年法律第二号）/g)).toHaveLength(1);

    // Paginated renders emit each direct-paragraph SupplProvision exactly once in order
    const p1 = renderLawMarkdown(lawWithDirectSuppl, { offset: 0, limit: 1 });
    expect(p1.markdown).not.toContain("令和二年改正は公布の日から施行する。");
    expect(p1.markdown).not.toContain("令和六年改正は政令で定める日から施行する。");

    const p2 = renderLawMarkdown(lawWithDirectSuppl, { offset: 1, limit: 1 });
    expect(p2.markdown).toContain("令和二年改正は公布の日から施行する。");
    expect(p2.markdown).toContain("令和四年附則の前置き項。");
    expect(p2.markdown).toContain("令和四年附則第一条。");
    expect(p2.markdown).not.toContain("令和六年改正は政令で定める日から施行する。");

    const p3 = renderLawMarkdown(lawWithDirectSuppl, { offset: 2, limit: 1 });
    expect(p3.markdown).not.toContain("令和二年改正は公布の日から施行する。");
    expect(p3.markdown).not.toContain("令和四年附則の前置き項。");
    expect(p3.markdown).toContain("令和四年附則第二条。");
    expect(p3.markdown).toContain("令和六年改正は政令で定める日から施行する。");

    // Out-of-range offset and includeSuppl=false omit supplementary provisions
    const pastEnd = renderLawMarkdown(lawWithDirectSuppl, { offset: 10, limit: 5 });
    expect(pastEnd.markdown).not.toContain("令和六年改正は政令で定める日から施行する。");

    const mainOnly = renderLawMarkdown(lawWithDirectSuppl, { includeSuppl: false });
    expect(mainOnly.markdown).toContain("本則第一条。");
    expect(mainOnly.markdown).not.toContain("令和二年改正は公布の日から施行する。");
    expect(mainOnly.markdown).not.toContain("令和六年改正は政令で定める日から施行する。");
  });

  it("renders direct paragraphs in MainProvision for article-less statutes on offset=0 only", () => {
    const paragraphOnlyLaw = {
      ...SAMPLE_RYOKAN_LAW_DATA,
      law_full_text: {
        tag: "Law",
        children: [
          {
            tag: "LawBody",
            children: [
              {
                tag: "MainProvision",
                children: [
                  {
                    tag: "Paragraph",
                    attr: { Num: "1" },
                    children: [
                      { tag: "ParagraphNum", children: ["１"] },
                      {
                        tag: "ParagraphSentence",
                        children: [{ tag: "Sentence", children: ["条見出しのない本則第一項。"] }],
                      },
                    ],
                  },
                ],
              },
              {
                tag: "SupplProvision",
                children: [
                  { tag: "SupplProvisionLabel", children: ["附　則"] },
                  {
                    tag: "Paragraph",
                    attr: { Num: "1" },
                    children: [
                      {
                        tag: "ParagraphSentence",
                        children: [{ tag: "Sentence", children: ["この省令は、公布の日から施行する。"] }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    };

    const rendered = renderLawMarkdown(paragraphOnlyLaw);
    expect(rendered.totalArticles).toBe(0);
    expect(rendered.markdown).toContain("**１**　条見出しのない本則第一項。");
    expect(rendered.markdown).toContain("## 附　則");
    expect(rendered.markdown).toContain("この省令は、公布の日から施行する。");

    const shifted = renderLawMarkdown(paragraphOnlyLaw, { offset: 1 });
    expect(shifted.markdown).not.toContain("条見出しのない本則第一項。");
    expect(shifted.markdown).not.toContain("この省令は、公布の日から施行する。");

    const truncatedParagraphOnly = renderLawMarkdown(paragraphOnlyLaw, { maxChars: 220 });
    expect(truncatedParagraphOnly.truncated).toBe(true);
    expect(truncatedParagraphOnly.markdown).toContain("条文（`<Article>`）がなく");
    expect(truncatedParagraphOnly.markdown).toContain(SAMPLE_RYOKAN_LAW_DATA.law_info.law_id);
    expect(truncatedParagraphOnly.markdown).not.toContain("get_law_toc");
  });

  it("preserves interleaved paragraph order in mixed SupplProvision and keeps duplicate-label SupplProvision headings distinct", () => {
    const interleavedLaw = {
      ...SAMPLE_RYOKAN_LAW_DATA,
      law_full_text: {
        tag: "Law",
        children: [
          {
            tag: "LawBody",
            children: [
              {
                tag: "SupplProvision",
                children: [
                  { tag: "SupplProvisionLabel", children: ["附則"] },
                  {
                    tag: "Paragraph",
                    attr: { Num: "1" },
                    children: [
                      {
                        tag: "ParagraphSentence",
                        children: [{ tag: "Sentence", children: ["最初の附則（段落のみ）。"] }],
                      },
                    ],
                  },
                ],
              },
              {
                tag: "SupplProvision",
                children: [
                  { tag: "SupplProvisionLabel", children: ["附則"] },
                  {
                    tag: "Article",
                    attr: { Num: "1" },
                    children: [
                      { tag: "ArticleTitle", children: ["第一条"] },
                      {
                        tag: "Paragraph",
                        attr: { Num: "1" },
                        children: [
                          {
                            tag: "ParagraphSentence",
                            children: [{ tag: "Sentence", children: ["二番目の附則の第一条。"] }],
                          },
                        ],
                      },
                    ],
                  },
                  {
                    tag: "Paragraph",
                    attr: { Num: "2" },
                    children: [
                      { tag: "ParagraphNum", children: ["２"] },
                      {
                        tag: "ParagraphSentence",
                        children: [{ tag: "Sentence", children: ["第一条と第二条の間にある直下段落。"] }],
                      },
                    ],
                  },
                  {
                    tag: "Article",
                    attr: { Num: "2" },
                    children: [
                      { tag: "ArticleTitle", children: ["第二条"] },
                      {
                        tag: "Paragraph",
                        attr: { Num: "1" },
                        children: [
                          {
                            tag: "ParagraphSentence",
                            children: [{ tag: "Sentence", children: ["二番目の附則の第二条。"] }],
                          },
                        ],
                      },
                    ],
                  },
                  {
                    tag: "Paragraph",
                    attr: { Num: "3" },
                    children: [
                      { tag: "ParagraphNum", children: ["３"] },
                      {
                        tag: "ParagraphSentence",
                        children: [{ tag: "Sentence", children: ["第二条の後にある直下段落。"] }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    };

    const full = renderLawMarkdown(interleavedLaw);
    // Both distinct SupplProvision elements keep their own "## 附則" heading
    const headingMatches = full.markdown.match(/^## 附則$/gm) ?? [];
    expect(headingMatches).toHaveLength(2);

    const idxP0 = full.markdown.indexOf("最初の附則（段落のみ）。");
    const idxA1 = full.markdown.indexOf("二番目の附則の第一条。");
    const idxMid = full.markdown.indexOf("第一条と第二条の間にある直下段落。");
    const idxA2 = full.markdown.indexOf("二番目の附則の第二条。");
    const idxTail = full.markdown.indexOf("第二条の後にある直下段落。");
    expect(idxP0).toBeGreaterThan(-1);
    expect(idxA1).toBeGreaterThan(idxP0);
    expect(idxMid).toBeGreaterThan(idxA1);
    expect(idxA2).toBeGreaterThan(idxMid);
    expect(idxTail).toBeGreaterThan(idxA2);

    // Pagination keeps each interleaved paragraph attached in statutory order without duplicating
    const page1 = renderLawMarkdown(interleavedLaw, { offset: 0, limit: 1 });
    expect((page1.markdown.match(/^## 附則$/gm) ?? []).length).toBe(2);
    expect(page1.markdown).toContain("最初の附則（段落のみ）。");
    expect(page1.markdown).toContain("二番目の附則の第一条。");
    expect(page1.markdown).toContain("第一条と第二条の間にある直下段落。");
    expect(page1.markdown.indexOf("第一条と第二条の間にある直下段落。")).toBeGreaterThan(
      page1.markdown.indexOf("二番目の附則の第一条。"),
    );
    expect(page1.markdown).not.toContain("二番目の附則の第二条。");
    expect(page1.markdown).not.toContain("第二条の後にある直下段落。");

    const page2 = renderLawMarkdown(interleavedLaw, { offset: 1, limit: 1 });
    expect(page2.markdown).not.toContain("最初の附則（段落のみ）。");
    expect(page2.markdown).not.toContain("第一条と第二条の間にある直下段落。");
    expect(page2.markdown).toContain("二番目の附則の第二条。");
    expect(page2.markdown).toContain("第二条の後にある直下段落。");
    expect(page2.markdown.indexOf("第二条の後にある直下段落。")).toBeGreaterThan(
      page2.markdown.indexOf("二番目の附則の第二条。"),
    );
  });
});
