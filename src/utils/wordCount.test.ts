import { describe, expect, it } from "vitest";

import { countChineseStats, extractPlainTextFromSerializedContent, getBookStats } from "./wordCount";

describe("countChineseStats", () => {
  it("counts chinese characters without punctuation", () => {
    expect(countChineseStats("你好，世界！")).toEqual({
      chineseChars: 4,
      totalChars: 4,
      punctuation: 2,
      paragraphs: 1,
    });
  });

  it("counts mixed chinese and english content", () => {
    expect(countChineseStats("Hello，世界 2026。")).toEqual({
      chineseChars: 2,
      totalChars: 11,
      punctuation: 2,
      paragraphs: 1,
    });
  });

  it("ignores blank lines when counting paragraphs", () => {
    expect(countChineseStats("第一段\n\n   \n第二段")).toEqual({
      chineseChars: 6,
      totalChars: 6,
      punctuation: 0,
      paragraphs: 2,
    });
  });

  it("counts cjk extension a characters", () => {
    expect(countChineseStats("㐀，㐁")).toEqual({
      chineseChars: 2,
      totalChars: 2,
      punctuation: 1,
      paragraphs: 1,
    });
  });
});

describe("serialized tiptap content helpers", () => {
  it("extracts text from tiptap json", () => {
    const content = JSON.stringify({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "第一段。" }] },
        { type: "paragraph", content: [{ type: "text", text: "Second line!" }] },
      ],
    });

    expect(extractPlainTextFromSerializedContent(content)).toBe("第一段。\nSecond line!");
  });

  it("aggregates book stats across chapters", () => {
    const stats = getBookStats([
      {
        id: "1",
        projectId: "p",
        title: "一",
        content: JSON.stringify({
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "你好。" }] }],
        }),
        timelineLabel: "",
        timelineOrder: 0,
        tags: [],
        sortOrder: 0,
        createdAt: "",
        updatedAt: "",
      },
      {
        id: "2",
        projectId: "p",
        title: "二",
        content: JSON.stringify({
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "World!" }] }],
        }),
        timelineLabel: "",
        timelineOrder: 1,
        tags: [],
        sortOrder: 1,
        createdAt: "",
        updatedAt: "",
      },
    ]);

    expect(stats).toEqual({
      chineseChars: 2,
      totalChars: 7,
      punctuation: 2,
      paragraphs: 2,
    });
  });
});
