import type {
  EgovAstElement,
  EgovKeywordResponse,
  EgovLawDataResponse,
  EgovLawRevisionsResponse,
  EgovLawsResponse,
} from "../src/types.ts";

export const SAMPLE_RYOKAN_LAW_DATA: EgovLawDataResponse = {
  attached_files_info: null,
  law_info: {
    law_type: "Act",
    law_id: "323AC0000000138",
    law_num: "昭和二十三年法律第百三十八号",
    law_num_era: "Showa",
    law_num_year: 23,
    law_num_type: "Act",
    law_num_num: "138",
    promulgation_date: "1948-07-12",
  },
  revision_info: {
    law_revision_id: "323AC0000000138_20250601_504AC0000000068",
    law_type: "Act",
    law_title: "旅館業法",
    law_title_kana: "りょかんぎょうほう",
    abbrev: "",
    category: "厚生",
    updated: "2025-06-01T03:02:55+09:00",
    amendment_promulgate_date: "2022-06-17",
    amendment_enforcement_date: "2025-06-01",
    amendment_law_id: "504AC0000000068",
    amendment_law_title: "刑法等の一部を改正する法律の施行に伴う関係法律の整理等に関する法律",
    amendment_law_num: "令和四年法律第六十八号",
    repeal_status: "None",
    current_revision_status: "CurrentEnforced",
  },
  law_full_text: {
    tag: "Law",
    attr: { Era: "Showa", Lang: "ja", LawType: "Act", Num: "138", Year: "23" },
    children: [
      { tag: "LawNum", attr: {}, children: ["昭和二十三年法律第百三十八号"] },
      {
        tag: "LawBody",
        attr: {},
        children: [
          { tag: "LawTitle", attr: {}, children: ["旅館業法"] },
          {
            tag: "MainProvision",
            attr: {},
            children: [
              {
                tag: "Chapter",
                attr: { Num: "1" },
                children: [
                  { tag: "ChapterTitle", attr: {}, children: ["第一章　総則"] },
                  {
                    tag: "Article",
                    attr: { Num: "1" },
                    children: [
                      { tag: "ArticleCaption", attr: {}, children: ["（目的）"] },
                      { tag: "ArticleTitle", attr: {}, children: ["第一条"] },
                      {
                        tag: "Paragraph",
                        attr: { Num: "1" },
                        children: [
                          { tag: "ParagraphNum", attr: {}, children: [] },
                          {
                            tag: "ParagraphSentence",
                            attr: {},
                            children: [
                              {
                                tag: "Sentence",
                                attr: { Num: "1" },
                                children: [
                                  "この法律は、",
                                  {
                                    tag: "Ruby",
                                    children: ["旅館業", { tag: "Rt", children: ["りょかんぎょう"] }],
                                  },
                                  "の業務の適正な運営を確保することを目的とする。",
                                ],
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                  {
                    tag: "Article",
                    attr: { Num: "2" },
                    children: [
                      { tag: "ArticleCaption", attr: {}, children: ["（定義）"] },
                      { tag: "ArticleTitle", attr: {}, children: ["第二条"] },
                      {
                        tag: "Paragraph",
                        attr: { Num: "1" },
                        children: [
                          { tag: "ParagraphNum", attr: {}, children: [] },
                          {
                            tag: "ParagraphSentence",
                            attr: {},
                            children: [
                              {
                                tag: "Sentence",
                                attr: { Num: "1" },
                                children: ["この法律で「旅館業」とは、次に掲げる営業をいう。"],
                              },
                            ],
                          },
                          {
                            tag: "Item",
                            attr: { Num: "1" },
                            children: [
                              { tag: "ItemTitle", attr: {}, children: ["一"] },
                              {
                                tag: "ItemSentence",
                                attr: {},
                                children: [
                                  {
                                    tag: "Sentence",
                                    attr: { Num: "1" },
                                    children: ["旅館・ホテル営業"],
                                  },
                                ],
                              },
                              {
                                tag: "Subitem1",
                                attr: { Num: "1" },
                                children: [
                                  { tag: "Subitem1Title", attr: {}, children: ["イ"] },
                                  {
                                    tag: "Subitem1Sentence",
                                    attr: {},
                                    children: [
                                      {
                                        tag: "Sentence",
                                        attr: { Num: "1" },
                                        children: ["施設を設け宿泊料を受けて人を宿泊させる営業"],
                                      },
                                    ],
                                  },
                                ],
                              },
                            ],
                          },
                          {
                            tag: "Item",
                            attr: { Num: "2" },
                            children: [
                              { tag: "ItemTitle", attr: {}, children: ["二"] },
                              {
                                tag: "ItemSentence",
                                attr: {},
                                children: [
                                  {
                                    tag: "Column",
                                    attr: { Num: "1" },
                                    children: [{ tag: "Sentence", children: ["簡易宿所営業"] }],
                                  },
                                  {
                                    tag: "Column",
                                    attr: { Num: "2" },
                                    children: [{ tag: "Sentence", children: ["多数人で共用する施設"] }],
                                  },
                                ],
                              },
                            ],
                          },
                        ],
                      },
                      {
                        tag: "Paragraph",
                        attr: { Num: "2" },
                        children: [
                          { tag: "ParagraphNum", attr: {}, children: ["２"] },
                          {
                            tag: "ParagraphSentence",
                            attr: {},
                            children: [
                              {
                                tag: "Sentence",
                                attr: { Num: "1" },
                                children: ["この法律で「宿泊」とは、寝具を使用して施設を利用することをいう。"],
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
              {
                tag: "Chapter",
                attr: { Num: "2" },
                children: [
                  { tag: "ChapterTitle", attr: {}, children: ["第二章　営業の許可等"] },
                  {
                    tag: "Section",
                    attr: { Num: "1" },
                    children: [
                      { tag: "SectionTitle", attr: {}, children: ["第一節　宿泊者名簿"] },
                      {
                        tag: "Article",
                        attr: { Num: "6" },
                        children: [
                          { tag: "ArticleCaption", attr: {}, children: ["（宿泊者名簿）"] },
                          { tag: "ArticleTitle", attr: {}, children: ["第六条"] },
                          {
                            tag: "Paragraph",
                            attr: { Num: "1" },
                            children: [
                              { tag: "ParagraphNum", attr: {}, children: [] },
                              {
                                tag: "ParagraphSentence",
                                attr: {},
                                children: [
                                  {
                                    tag: "Sentence",
                                    attr: { Num: "1" },
                                    children: ["営業者は、宿泊者名簿を備えなければならない。"],
                                  },
                                ],
                              },
                              {
                                tag: "TableStruct",
                                children: [
                                  { tag: "TableStructTitle", children: ["記載事項表"] },
                                  {
                                    tag: "Table",
                                    children: [
                                      {
                                        tag: "TableRow",
                                        children: [
                                          { tag: "TableColumn", children: [{ tag: "Sentence", children: ["項目"] }] },
                                          { tag: "TableColumn", children: [{ tag: "Sentence", children: ["内容"] }] },
                                        ],
                                      },
                                      {
                                        tag: "TableRow",
                                        children: [
                                          { tag: "TableColumn", children: [{ tag: "Sentence", children: ["氏名"] }] },
                                          { tag: "TableColumn", children: [{ tag: "Sentence", children: ["宿泊者の氏名"] }] },
                                        ],
                                      },
                                    ],
                                  },
                                ],
                              },
                            ],
                          },
                        ],
                      },
                      {
                        tag: "Article",
                        attr: { Num: "6_2" },
                        children: [
                          { tag: "ArticleCaption", attr: {}, children: ["（特例）"] },
                          { tag: "ArticleTitle", attr: {}, children: ["第六条の二"] },
                          {
                            tag: "Paragraph",
                            attr: { Num: "1" },
                            children: [
                              { tag: "ParagraphNum", attr: {}, children: [] },
                              {
                                tag: "ParagraphSentence",
                                attr: {},
                                children: [
                                  {
                                    tag: "Sentence",
                                    attr: { Num: "1" },
                                    children: ["電磁的記録による備付けの特例を定める。"],
                                  },
                                ],
                              },
                            ],
                          },
                        ],
                      },
                      {
                        tag: "Article",
                        attr: { Num: "14" },
                        children: [
                          { tag: "ArticleTitle", attr: {}, children: ["第十四条"] },
                          {
                            tag: "Paragraph",
                            attr: { Num: "1" },
                            children: [
                              { tag: "ParagraphNum", attr: {}, children: [] },
                              {
                                tag: "ParagraphSentence",
                                attr: {},
                                children: [
                                  {
                                    tag: "Sentence",
                                    attr: { Num: "1" },
                                    children: ["罰則規定とする。"],
                                  },
                                ],
                              },
                            ],
                          },
                        ],
                      },
                      {
                        tag: "Article",
                        attr: { Num: "709" },
                        children: [
                          { tag: "ArticleCaption", attr: {}, children: ["（不法行為テスト条）"] },
                          { tag: "ArticleTitle", attr: {}, children: ["第七百九条"] },
                          {
                            tag: "Paragraph",
                            attr: { Num: "1" },
                            children: [
                              { tag: "ParagraphNum", attr: {}, children: [] },
                              {
                                tag: "ParagraphSentence",
                                attr: {},
                                children: [
                                  {
                                    tag: "Sentence",
                                    attr: { Num: "1" },
                                    children: ["漢数字七百九条のテスト。"],
                                  },
                                ],
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
          {
            tag: "SupplProvision",
            attr: { AmendLawNum: "令和五年法律第五十二号" },
            children: [
              { tag: "SupplProvisionLabel", attr: {}, children: ["附　則"] },
              {
                tag: "Article",
                attr: { Num: "1" },
                children: [
                  { tag: "ArticleCaption", attr: {}, children: ["（施行期日）"] },
                  { tag: "ArticleTitle", attr: {}, children: ["第一条"] },
                  {
                    tag: "Paragraph",
                    attr: { Num: "1" },
                    children: [
                      { tag: "ParagraphNum", attr: {}, children: [] },
                      {
                        tag: "ParagraphSentence",
                        attr: {},
                        children: [
                          {
                            tag: "Sentence",
                            attr: { Num: "1" },
                            children: ["この法律は、公布の日から起算して六月を超えない範囲内において施行する。"],
                          },
                        ],
                      },
                    ],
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

export const SAMPLE_LAWS_SEARCH_RESPONSE: EgovLawsResponse = {
  total_count: 2,
  count: 2,
  next_offset: null,
  laws: [
    {
      law_info: SAMPLE_RYOKAN_LAW_DATA.law_info,
      revision_info: SAMPLE_RYOKAN_LAW_DATA.revision_info,
      current_revision_info: SAMPLE_RYOKAN_LAW_DATA.revision_info,
    },
    {
      law_info: {
        law_type: "CabinetOrder",
        law_id: "332CO0000000152",
        law_num: "昭和三十二年政令第百五十二号",
        promulgation_date: "1957-06-21",
      },
      revision_info: {
        law_revision_id: "332CO0000000152_20231213_505CO0000000247",
        law_type: "CabinetOrder",
        law_title: "旅館業法施行令",
        law_title_kana: "りょかんぎょうほうしこうれい",
        abbrev: null,
        category: "厚生",
        updated: "2023-12-13T00:00:00+09:00",
        amendment_enforcement_date: "2023-12-13",
        repeal_status: "None",
        current_revision_status: "CurrentEnforced",
      },
    },
  ],
};

export const SAMPLE_ABBREV_SEARCH_RESPONSE: EgovLawsResponse = {
  total_count: 1,
  count: 1,
  next_offset: null,
  laws: [
    {
      law_info: {
        law_type: "Act",
        law_id: "415AC0000000057",
        law_num: "平成十五年法律第五十七号",
        promulgation_date: "2003-05-30",
      },
      revision_info: {
        law_revision_id: "415AC0000000057_20261102_508AC0000000062",
        law_type: "Act",
        law_title: "個人情報の保護に関する法律",
        law_title_kana: "こじんじょうほうのほごにかんするほうりつ",
        abbrev: "個人情報保護法",
        category: "憲法",
        updated: "2026-11-02T01:26:24+09:00",
        amendment_enforcement_date: "2026-11-02",
        repeal_status: "None",
        current_revision_status: "CurrentEnforced",
      },
    },
  ],
};

export const SAMPLE_AMBIGUOUS_SEARCH_RESPONSE: EgovLawsResponse = {
  total_count: 2,
  count: 2,
  next_offset: null,
  laws: [
    {
      law_info: {
        law_type: "Act",
        law_id: "322AC0000000164",
        law_num: "昭和二十二年法律第百六十四号",
      },
      revision_info: {
        law_revision_id: "322AC0000000164_20261001_507AC0000000087",
        law_type: "Act",
        law_title: "児童福祉法",
        abbrev: "児福法",
        repeal_status: "None",
      },
    },
    {
      law_info: {
        law_type: "Act",
        law_id: "338AC0000000133",
        law_num: "昭和三十八年法律第百三十三号",
      },
      revision_info: {
        law_revision_id: "338AC0000000133_20250601_504AC0000000068",
        law_type: "Act",
        law_title: "老人福祉法",
        abbrev: null,
        repeal_status: "None",
      },
    },
  ],
};

export const SAMPLE_KEYWORD_RESPONSE: EgovKeywordResponse = {
  total_count: 1,
  sentence_count: 1,
  next_offset: null,
  items: [
    {
      law_info: SAMPLE_RYOKAN_LAW_DATA.law_info,
      revision_info: SAMPLE_RYOKAN_LAW_DATA.revision_info,
      sentences: [
        {
          position: "mainprovision",
          text: "営業者は、<span class=\"match\">宿泊者名簿</span>を備えなければならない。",
        },
      ],
    },
  ],
};

export const SAMPLE_REVISIONS_RESPONSE: EgovLawRevisionsResponse = {
  law_info: SAMPLE_RYOKAN_LAW_DATA.law_info,
  revisions: [
    SAMPLE_RYOKAN_LAW_DATA.revision_info,
    {
      law_revision_id: "323AC0000000138_20231213_505AC0000000052",
      law_type: "Act",
      law_title: "旅館業法",
      law_title_kana: "りょかんぎょうほう",
      abbrev: null,
      category: "厚生",
      updated: "2025-06-01T03:02:55+09:00",
      amendment_promulgate_date: "2023-06-14",
      amendment_enforcement_date: "2023-12-13",
      amendment_law_id: "505AC0000000052",
      amendment_law_title: "生活衛生関係営業等の事業活動の継続に資する環境の整備を図るための旅館業法等の一部を改正する法律",
      amendment_law_num: "令和五年法律第五十二号",
      repeal_status: "None",
      current_revision_status: "PreviousEnforced",
    },
  ],
};

function makeSimpleArticle(num: string, title: string, caption?: string): EgovAstElement {
  const children: EgovAstElement[] = [];
  if (caption) {
    children.push({ tag: "ArticleCaption", attr: {}, children: [caption] });
  }
  children.push({ tag: "ArticleTitle", attr: {}, children: [title] });
  children.push({
    tag: "Paragraph",
    attr: { Num: "1" },
    children: [
      { tag: "ParagraphNum", attr: {}, children: [] },
      {
        tag: "ParagraphSentence",
        attr: {},
        children: [{ tag: "Sentence", attr: { Num: "1" }, children: [`${title}の本文。`] }],
      },
    ],
  });
  return { tag: "Article", attr: { Num: num }, children };
}

export function createLargeCivilCodeFixture(): EgovLawDataResponse {
  const generalArticles: EgovAstElement[] = [];
  for (let i = 1; i <= 50; i++) {
    generalArticles.push(makeSimpleArticle(String(i), `第${i}条`, `（総則第${i}項）`));
  }
  generalArticles.push(makeSimpleArticle("170:174", "第百七十条から第百七十四条まで"));

  const obligationGeneralArticles: EgovAstElement[] = [];
  for (let i = 399; i <= 448; i++) {
    obligationGeneralArticles.push(makeSimpleArticle(String(i), `第${i}条`, `（債権総則第${i}項）`));
  }

  const tortArticles: EgovAstElement[] = [
    makeSimpleArticle("709", "第七百九条", "（不法行為による損害賠償）"),
    makeSimpleArticle("710", "第七百十条", "（財産以外の損害の賠償）"),
    makeSimpleArticle("715", "第七百十五条", "（使用者等の責任）"),
    makeSimpleArticle("724", "第七百二十四条", "（不法行為による損害賠償請求権の消滅時効）"),
    makeSimpleArticle(
      "724_2",
      "第七百二十四条の二",
      "（人の生命又は身体を害する不法行為による損害賠償請求権の消滅時効）",
    ),
  ];

  const supplProvisions: EgovAstElement[] = [1, 2, 3, 4, 5].map((idx) => ({
    tag: "SupplProvision",
    attr: { AmendLawNum: `令和${idx}年法律第${idx * 10}号` },
    children: [
      { tag: "SupplProvisionLabel", attr: {}, children: ["附　則"] },
      makeSimpleArticle("1", "第一条", "（施行期日）"),
      makeSimpleArticle("2", "第二条", "（経過措置）"),
    ],
  }));

  return {
    attached_files_info: null,
    law_info: {
      law_type: "Act",
      law_id: "129AC0000000089",
      law_num: "明治二十九年法律第八十九号",
      promulgation_date: "1896-04-27",
    },
    revision_info: {
      law_revision_id: "129AC0000000089_20260401_506AC0000000033",
      law_type: "Act",
      law_title: "民法",
      law_title_kana: "みんぽう",
      abbrev: null,
      category: "民事",
      updated: "2026-04-01T00:00:00+09:00",
      amendment_enforcement_date: "2026-04-01",
      repeal_status: "None",
      current_revision_status: "CurrentEnforced",
    },
    law_full_text: {
      tag: "Law",
      attr: { Era: "Meiji", Lang: "ja", LawType: "Act", Num: "89", Year: "29" },
      children: [
        {
          tag: "LawBody",
          attr: {},
          children: [
            { tag: "LawTitle", attr: {}, children: ["民法"] },
            {
              tag: "MainProvision",
              attr: {},
              children: [
                {
                  tag: "Part",
                  attr: { Num: "1" },
                  children: [
                    { tag: "PartTitle", attr: {}, children: ["第一編　総則"] },
                    {
                      tag: "Chapter",
                      attr: { Num: "1" },
                      children: [
                        { tag: "ChapterTitle", attr: {}, children: ["第一章　通則"] },
                        ...generalArticles,
                      ],
                    },
                  ],
                },
                {
                  tag: "Part",
                  attr: { Num: "3" },
                  children: [
                    { tag: "PartTitle", attr: {}, children: ["第三編　債権"] },
                    {
                      tag: "Chapter",
                      attr: { Num: "1" },
                      children: [
                        { tag: "ChapterTitle", attr: {}, children: ["第一章　総則"] },
                        ...obligationGeneralArticles,
                      ],
                    },
                    {
                      tag: "Chapter",
                      attr: { Num: "5" },
                      children: [
                        { tag: "ChapterTitle", attr: {}, children: ["第五章　不法行為"] },
                        ...tortArticles,
                      ],
                    },
                  ],
                },
              ],
            },
            ...supplProvisions,
          ],
        },
      ],
    },
  };
}

export const SAMPLE_LARGE_CIVIL_CODE_DATA: EgovLawDataResponse = createLargeCivilCodeFixture();

export const SAMPLE_MIXED_LAWS_SEARCH_RESPONSE: EgovLawsResponse = {
  total_count: 39,
  count: 2,
  next_offset: 8,
  laws: [
    ...SAMPLE_ABBREV_SEARCH_RESPONSE.laws,
    {
      law_info: {
        law_type: "Act",
        law_id: "415AC0000000058",
        law_num: "平成十五年法律第五十八号",
        promulgation_date: "2003-05-30",
      },
      revision_info: {
        law_revision_id: "415AC0000000058_20220401_503AC0000000037",
        law_type: "Act",
        law_title: "行政機関の保有する個人情報の保護に関する法律",
        law_title_kana: "ぎょうせいきかんのほゆうするこじんじょうほうのほごにかんするほうりつ",
        abbrev: "行政機関個人情報保護法",
        category: "行政手続",
        updated: "2023-12-26T10:39:30+09:00",
        amendment_enforcement_date: "2022-04-01",
        repeal_status: "Repeal",
        current_revision_status: "Repeal",
      },
    },
  ],
};

export const SAMPLE_LONG_SNIPPET_KEYWORD_RESPONSE: EgovKeywordResponse = {
  total_count: 15,
  sentence_count: 2,
  next_offset: 8,
  items: [
    {
      law_info: SAMPLE_RYOKAN_LAW_DATA.law_info,
      revision_info: SAMPLE_RYOKAN_LAW_DATA.revision_info,
      sentences: [
        {
          position: "mainprovision",
          text: `営業者は、\n　　<span class="match">宿泊者名簿</span>を備え、${"あ".repeat(220)}。`,
        },
        {
          position: "amendsupplprovision",
          text: `附則の<span class="match">宿泊者名簿</span>に関する経過措置。`,
        },
      ],
    },
  ],
};
