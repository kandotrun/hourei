import { describe, expect, it } from "vitest";
import {
  extractInlineText,
  extractToc,
  findArticles,
  parseJapaneseNumber,
  renderLawMarkdown,
  renderTocMarkdown,
} from "../src/parser.ts";
import { SAMPLE_RYOKAN_LAW_DATA } from "./fixtures.ts";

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
