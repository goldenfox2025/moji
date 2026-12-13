import type { Chapter, WritingStats } from "../types";

const CHINESE_CHAR_REGEX = /[\u3400-\u4dbf\u4e00-\u9fff]/gu;
const PUNCTUATION_REGEX = /[\p{P}]/gu;
const WHITESPACE_REGEX = /\s/gu;

function countMatches(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

function walkNode(node: unknown, parts: string[]): void {
  if (!node || typeof node !== "object") {
    return;
  }

  const record = node as Record<string, unknown>;

  if (record.type === "hardBreak") parts.push("\n");
  if (record.type === "reference") {
    const attrs = record.attrs as Record<string, unknown> | undefined;
    if (typeof attrs?.label === "string") parts.push(attrs.label);
  }
  if (typeof record.text === "string") {
    parts.push(record.text);
  }

  if (Array.isArray(record.content)) {
    record.content.forEach((child) => walkNode(child, parts));
    if (record.type === "paragraph" || record.type === "heading") {
      parts.push("\n");
    }
  }
}

export function countChineseStats(text: string): WritingStats {
  const paragraphs = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean).length;
  const chineseChars = countMatches(text, CHINESE_CHAR_REGEX);
  const punctuation = countMatches(text, PUNCTUATION_REGEX);
  const withoutWhitespace = text.replace(WHITESPACE_REGEX, "");
  const totalChars = Array.from(withoutWhitespace.replace(PUNCTUATION_REGEX, "")).length;

  return {
    chineseChars,
    totalChars,
    punctuation,
    paragraphs,
  };
}

export function extractPlainTextFromSerializedContent(content: string): string {
  if (!content) {
    return "";
  }

  try {
    const parsed = JSON.parse(content) as unknown;
    const parts: string[] = [];
    walkNode(parsed, parts);
    return parts
      .join("")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  } catch {
    return "";
  }
}

const cache = new WeakMap<Chapter, WritingStats>();
export function getChapterStats(chapter?: Chapter | null): WritingStats {
  if (!chapter) {
    return {
      chineseChars: 0,
      totalChars: 0,
      punctuation: 0,
      paragraphs: 0,
    };
  }

  let value = cache.get(chapter);
  if (!value) {
    value = countChineseStats(extractPlainTextFromSerializedContent(chapter.content));
    cache.set(chapter, value);
  }
  return value;
}

export function getBookStats(chapters: Chapter[]): WritingStats {
  return countChineseStats(
    chapters.map((chapter) => extractPlainTextFromSerializedContent(chapter.content)).join("\n"),
  );
}
