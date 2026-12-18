import type { Chapter, ProjectFile, Kind, ProjectSummary } from "../types";
import { getChapterStats, extractPlainTextFromSerializedContent as plain } from "./wordCount";
import type { JSONContent } from "@tiptap/core";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { ReferenceNode } from "./referenceNode";
import { getLang, t, type Lang } from "./i18n";

export const uid = () => crypto.randomUUID();
export const now = () => new Date().toISOString();
export function localDay(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export const format = (n: number, lang: Lang = getLang()) =>
  n.toLocaleString(lang === "en" ? "en-US" : "zh-CN");
export function dateLabel(iso: string, lang: Lang = getLang()) {
  const d = new Date(iso);
  if (localDay(d) === localDay()) return (lang === "en" ? "Today " : "今天 ") + d.toTimeString().slice(0, 5);
  return d.toLocaleDateString(lang === "en" ? "en-US" : "zh-CN", {
    month: lang === "en" ? "short" : "long",
    day: "numeric",
    ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}),
  });
}
export function formatTimestampLabel(iso?: string) {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return localDay();
  return (
    localDay(d) +
    " " +
    String(d.getHours()).padStart(2, "0") +
    ":" +
    String(d.getMinutes()).padStart(2, "0")
  );
}
export function formatShortDateLabel(iso?: string, nowDate = new Date()) {
  const d = iso ? new Date(iso) : nowDate;
  if (Number.isNaN(d.getTime())) return localDay(nowDate).slice(5);
  const mmdd = String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  return d.getFullYear() !== nowDate.getFullYear()
    ? String(d.getFullYear()).slice(-2) + "-" + mmdd
    : mmdd;
}
export function toDoc(text: string) {
  return JSON.stringify({
    type: "doc",
    content: text
      .split(/\r?\n/)
      .map((line) =>
        line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" },
      ),
  });
}
export function newChapter(projectId: string, index: number, title = "", body = ""): Chapter {
  return {
    id: uid(),
    projectId,
    title,
    content: toDoc(body),
    timelineLabel: "",
    timelineOrder: index,
    sortOrder: index,
    tags: [],
    createdAt: now(),
    updatedAt: now(),
  };
}
export function newFile(name: string, kind: Kind, author = "", cover = 0): ProjectFile {
  const id = uid();
  return {
    project: {
      id,
      name: name.trim(),
      author,
      cover,
      kind,
      description: "",
      createdAt: now(),
      updatedAt: now(),
    },
    chapters: [newChapter(id, 0, "")],
  };
}
export function chapterPreview(content: string) {
  return (
    plain(content)
      .split("\n")
      .find((line) => line.trim())
      ?.trim()
      .slice(0, 30) || ""
  );
}
export function chapterLabel(c: Pick<Chapter, "title" | "content">, lang: Lang = getLang()) {
  return c.title.trim() || chapterPreview(c.content) || t(lang).untitledChapter;
}
export function chapterBadge(c: Pick<Chapter, "createdAt">, index: number, timeMode: boolean) {
  return timeMode ? formatShortDateLabel(c.createdAt) : String(index + 1).padStart(2, "0");
}
export function isFolderSummary(p: Pick<ProjectSummary, "kind" | "chapterCount">) {
  return p.kind === "novel" || p.chapterCount > 1;
}
export function standaloneOrderMap(
  docs: Pick<ProjectSummary, "id" | "kind" | "chapterCount" | "deletedAt" | "createdAt" | "updatedAt">[],
) {
  const singles = docs
    .filter((d) => !d.deletedAt && !isFolderSummary(d))
    .slice()
    .sort(
      (a, b) =>
        (a.createdAt || a.updatedAt).localeCompare(b.createdAt || b.updatedAt) ||
        a.id.localeCompare(b.id),
    );
  return new Map(singles.map((d, i) => [d.id, i + 1]));
}
export function draftName(file: ProjectFile, lang: Lang = getLang()) {
  return (
    file.project.name.trim() ||
    (file.chapters[0] ? chapterPreview(file.chapters[0].content) : "") ||
    t(lang).untitledDoc
  );
}
export function summarize(file: ProjectFile): ProjectSummary {
  const { notes, ...meta } = file.project;
  const current =
    file.chapters.find((c) => c.id === file.lastEditingPosition?.chapterId) ?? file.chapters[0];
  const starredChapters =
    file.project.kind === "essay" && file.chapters.length === 1
      ? undefined
      : file.chapters
          .filter((c) => c.starred)
          .map((c) => ({
            id: c.id,
            title: chapterLabel(c),
            createdAt: c.createdAt,
            sortOrder: c.sortOrder,
          }));
  return {
    ...meta,
    name: draftName(file),
    totalWords: file.chapters.reduce((n, c) => n + getChapterStats(c).totalChars, 0),
    chapterCount: file.chapters.length,
    latest: current ? chapterLabel(current) : "",
    ...(starredChapters?.length ? { starredChapters } : { starredChapters: undefined }),
  };
}
const schema = getSchema([StarterKit, ReferenceNode]);
export function splitDocument(content: string, pos: number) {
  const doc = schema.nodeFromJSON(JSON.parse(content));
  if (!Number.isInteger(pos) || pos < 1 || pos >= doc.content.size) return null;
  const first = doc.cut(0, pos),
    last = doc.cut(pos);
  if (!first.textContent.trim() || !last.textContent.trim()) return null;
  first.check();
  last.check();
  return [JSON.stringify(first.toJSON()), JSON.stringify(last.toJSON())] as const;
}
export function validateFile(raw: ProjectFile): ProjectFile {
  const tr = t();
  if (
    !raw?.project ||
    typeof raw.project.name !== "string" ||
    !Array.isArray(raw.chapters) ||
    (!raw.chapters.length && raw.project.kind !== "novel")
  )
    throw new Error(tr.invalidMojiFile);
  const ids = new Set<string>();
  const chapters = raw.chapters
    .map((c, i) => {
      if (
        !c.id ||
        typeof c.id !== "string" ||
        ids.has(c.id) ||
        typeof c.title !== "string" ||
        typeof c.content !== "string"
      )
        throw new Error(tr.invalidChapterInfo);
      ids.add(c.id);
      const doc = schema.nodeFromJSON(JSON.parse(c.content));
      if (doc.type !== schema.topNodeType) throw new Error(tr.unreadableChapter);
      doc.check();
      if (
        (c.tags != null && (!Array.isArray(c.tags) || c.tags.some((tag) => typeof tag !== "string"))) ||
        typeof (c.timelineLabel ?? "") !== "string"
      )
        throw new Error(tr.invalidChapterMeta);
      return {
        ...c,
        tags: c.tags ?? [],
        timelineLabel: c.timelineLabel ?? "",
        sortOrder: c.sortOrder ?? i,
        timelineOrder: c.timelineOrder ?? i,
        ...(c.scroll != null ? { scroll: Math.max(0, Math.round(c.scroll)) } : {}),
        starred: c.starred ? true : undefined,
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const { project } = raw;
  if ([project.author, project.description].some((value) => value != null && typeof value !== "string"))
    throw new Error(tr.invalidDocInfo);
  if (
    chapters.some(
      (ch) =>
        (ch.notes != null && typeof ch.notes !== "string") ||
        (ch.cursor != null && !Number.isInteger(ch.cursor)) ||
        (ch.scroll != null && (typeof ch.scroll !== "number" || !Number.isFinite(ch.scroll) || ch.scroll < 0)),
    )
  )
    throw new Error(tr.invalidChapterNotes);
  if (
    raw.lastEditingPosition &&
    (!Number.isInteger(raw.lastEditingPosition.cursorPosition) ||
      (raw.lastEditingPosition.scrollTop != null &&
        (typeof raw.lastEditingPosition.scrollTop !== "number" ||
          !Number.isFinite(raw.lastEditingPosition.scrollTop) ||
          raw.lastEditingPosition.scrollTop < 0)))
  )
    throw new Error(tr.invalidPosition);
  if (
    project.notes != null &&
    (!Array.isArray(project.notes) ||
      project.notes.some(
        (n) => ![n.id, n.title, n.text, n.category].every((v) => typeof v === "string"),
      ))
  )
    throw new Error(tr.invalidNotesFormat);
  return {
    ...raw,
    project: {
      ...project,
      author: project.author ?? "",
      description: project.description ?? "",
      cover: Number.isInteger(project.cover) ? project.cover : 0,
      kind: project.kind === "essay" && chapters.length === 1 ? "essay" : "novel",
      labelMode: project.labelMode === "time" ? "time" : undefined,
    },
    chapters,
    ...(raw.lastEditingPosition
      ? {
          lastEditingPosition: {
            chapterId: raw.lastEditingPosition.chapterId,
            cursorPosition: raw.lastEditingPosition.cursorPosition,
            ...(raw.lastEditingPosition.scrollTop != null
              ? { scrollTop: Math.max(0, Math.round(raw.lastEditingPosition.scrollTop)) }
              : {}),
          },
        }
      : {}),
  };
}
export function copyFile(original: ProjectFile, name = original.project.name): ProjectFile {
  const file = validateFile(original);
  const id = uid();
  return {
    ...file,
    project: { ...file.project, name, id, createdAt: now(), updatedAt: now() },
    chapters: file.chapters.map((c) => ({ ...c, projectId: id })),
  };
}
export function importText(text: string, name: string, kind: Kind, split = true) {
  const file = newFile(name, kind);
  const input = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (kind === "essay" || !split) {
    file.chapters[0].content = toDoc(input);
    return file;
  }
  const sections: Chapter[] = [];
  let title = "",
    lines: string[] = [];
  const flush = () => {
    if (!title && !lines.join("").trim()) return;
    sections.push(
      newChapter(file.project.id, sections.length, title || t().defaultPrefaceTitle, lines.join("\n")),
    );
  };
  for (const line of input.split("\n")) {
    if (
      /^(?:#{1,3}\s+.{1,80}|第[零〇一二三四五六七八九十百千万两\d]+[章回卷节部](?:[\s：:　、.-]?.{0,48})|Chapter\s+\d+(?:[\s:.-].{0,60})?)$/iu.test(
        line.trim(),
      )
    ) {
      flush();
      title = line.trim().replace(/^#+\s+/, "");
      lines = [];
    } else lines.push(line);
  }
  if (!title) file.chapters[0].content = toDoc(input);
  else {
    flush();
    file.chapters = sections;
  }
  return file;
}
function render(node: JSONContent, md: boolean): string {
  if (node.type === "reference") return String(node.attrs?.label || "");
  if (node.type === "text") {
    let text = node.text || "";
    if (md)
      for (const mark of node.marks ?? []) {
        const wrap: Record<string, string> = { bold: "**", italic: "*", strike: "~~", code: "\u0060" };
        const s = wrap[mark.type] || "";
        text = s + text + s;
      }
    return text;
  }
  if (node.type === "hardBreak") return md ? "  \n" : "\n";
  if (node.type === "horizontalRule") return "---";
  if (node.type === "orderedList" || node.type === "bulletList")
    return (node.content || [])
      .map(
        (c, i) =>
          (node.type === "bulletList" ? "- " : String((node.attrs?.start ?? 1) + i) + ". ") +
          render(c, md).replace(/\n/g, "\n  "),
      )
      .join("\n");
  const inline = node.type === "paragraph" || node.type === "heading" || node.type === "codeBlock";
  const text = (node.content || [])
    .map((item) => render(item, md))
    .join(inline ? "" : md && node.type === "doc" ? "\n\n" : "\n");
  if (md && node.type === "heading") return "#".repeat(node.attrs?.level || 2) + " " + text;
  if (node.type === "blockquote" && md) return text.replace(/^/gm, "> ");
  if (md && node.type === "codeBlock") return "\u0060\u0060\u0060\n" + text + "\n\u0060\u0060\u0060";
  return text;
}
export type ExportKind = "txt" | "md" | "json";
export function serialize(file: ProjectFile, kind: ExportKind, one?: string) {
  if (kind === "json") return JSON.stringify(file, null, 2);
  const md = kind === "md";
  const parts: string[] = [];
  if (!one && file.project.name.trim()) parts.push((md ? "# " : "") + file.project.name);
  for (let idx = 0; idx < file.chapters.length; idx++) {
    const c = file.chapters[idx];
    if (one && c.id !== one) continue;
    const heading =
      c.title.trim() ||
      (file.project.kind !== "essay" && !one
        ? file.project.labelMode === "time"
          ? formatTimestampLabel(c.createdAt)
          : String(idx + 1).padStart(2, "0")
        : "");
    if ((file.project.kind !== "essay" || one) && heading) parts.push((md ? "## " : "") + heading);
    parts.push(render(JSON.parse(c.content), md));
  }
  return parts.join("\n\n");
}
