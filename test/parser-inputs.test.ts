import { expect, it } from "vitest";
import { formatCompactArticleNum } from "../src/parser.js";

it("format full-width article ranges and branch numbers", () => {
  expect(formatCompactArticleNum("１２＿２：１３", "", "suppl")).toBe("附則第12条の2〜第13条");
  expect(formatCompactArticleNum("不明", "第一条")).toBe("第一条");
});
