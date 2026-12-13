import { describe, it, expect } from "vitest";
import {
  copyFile,
  formatShortDateLabel,
  importText,
  newFile,
  serialize,
  splitDocument,
  toDoc,
  validateFile,
} from "./manuscript";
import { example } from "./examples";
describe("portable manuscripts", () => {
  it("imports CRLF, prefaces and Chinese headings in reading order", () => {
    const f = importText("\uFEFF引子\r\n第一章 风\r\n春暖\r\n第2章：雨\r\n花开", "四季", "novel");
    expect(f.chapters.map((c) => c.title)).toEqual(["序言", "第一章 风", "第2章：雨"]);
    expect(serialize(f, "txt")).toBe("四季\n\n序言\n\n引子\n\n第一章 风\n\n春暖\n\n第2章：雨\n\n花开");
  });
  it("keeps essay headings in the body and omits the placeholder chapter title", () => {
    const book = importText("第一章 山\r第二章 水", "随记", "essay");
    expect(serialize(book, "md")).toBe("# 随记\n\n第一章 山\n\n第二章 水");
  });
  it("separates publishable text from private notes, restores a new ID", () => {
    const f = example("novel");
    f.chapters[0].notes = "保持私密";
    f.project.notes![0].title = "人物原型";
    for (const kind of ["txt", "md"] as const) {
      const text = serialize(f, kind);
      expect(text).not.toMatch(/保持私密|人物原型|九月初三 · 清晨/);
      expect(serialize(f, kind, f.chapters[0].id)).not.toContain("逆水的船");
    }
    const restored = copyFile(JSON.parse(serialize(f, "json")));
    expect(restored.project.id).not.toEqual(f.project.id);
    expect(restored.chapters[0].notes).toEqual("保持私密");
    expect(restored.chapters.every((c) => c.projectId === restored.project.id)).toBe(true);
    expect(restored.project.notes).toEqual(f.project.notes);
  });
  it("accepts legacy project files but rejects unreadable chapters and duplicate IDs", () => {
    const f = newFile("原作", "novel");
    delete f.project.kind;
    expect(validateFile(f).project.kind).toBe("novel");
    expect(() => validateFile({ ...f, chapters: [f.chapters[0], f.chapters[0]] })).toThrow();
    f.chapters[0].content = '{"type":"missing"}';
    expect(() => validateFile(f)).toThrow();
  });
  it("splits through a marked run without dropping styling or characters", () => {
    const body = JSON.stringify({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", marks: [{ type: "bold" }], text: "星夜" }] },
      ],
    });
    const parts = splitDocument(body, 2)!;
    expect(parts.map((s) => JSON.parse(s).content[0].content[0])).toEqual(
      ["星", "夜"].map((text) => ({ type: "text", marks: [{ type: "bold" }], text })),
    );
    expect(splitDocument(toDoc("星夜"), 1)).toBeNull();
    expect(splitDocument(toDoc("星夜"), 3)).toBeNull();
  });

  it("validates, exports and counts inline project reference nodes cleanly", () => {
    const f = newFile("引用测试", "essay");
    f.chapters[0].content = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "走向" },
            {
              type: "reference",
              attrs: { refType: "note", targetId: "n1", label: "白露渡", category: "地点" },
            },
            { type: "text", text: "。" },
          ],
        },
      ],
    });
    const validated = validateFile(f);
    expect(serialize(validated, "txt")).toBe("引用测试\n\n走向白露渡。");
    expect(serialize(validated, "md")).toBe("# 引用测试\n\n走向白露渡。");
  });

  it("includes short year in sidebar date labels across calendar years and allows empty projects", () => {
    const ref = new Date("2027-02-10T10:00:00");
    expect(formatShortDateLabel("2027-01-05T09:30:00", ref)).toBe("01-05");
    expect(formatShortDateLabel("2026-12-13T19:00:00", ref)).toBe("26-12-13");

    const emptyProject = { ...newFile("空项目", "novel"), chapters: [] };
    expect(validateFile(emptyProject).chapters).toEqual([]);
    expect(() => validateFile({ ...newFile("单篇", "essay"), chapters: [] })).toThrow();
  });
});
