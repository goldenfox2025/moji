export type Kind = "novel" | "essay";
export type LabelMode = "index" | "time";
export interface ReferenceNote {
  id: string;
  title: string;
  text: string;
  category: string;
}
export interface Project {
  id: string;
  name: string;
  kind?: Kind;
  labelMode?: LabelMode;
  author: string;
  description: string;
  notes?: ReferenceNote[];
  cover?: number;
  createdAt: string;
  updatedAt: string;
}
export interface Chapter {
  id: string;
  projectId: string;
  title: string;
  content: string;
  timelineLabel: string;
  timelineOrder: number;
  tags: string[];
  notes?: string;
  sortOrder: number;
  cursor?: number;
  scroll?: number;
  starred?: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface StarredEntry {
  id: string;
  title: string;
  createdAt: string;
  sortOrder: number;
}
export interface LastEditingPosition {
  chapterId: string;
  cursorPosition: number;
  scrollTop?: number;
}
export interface WritingStats {
  chineseChars: number;
  totalChars: number;
  punctuation: number;
  paragraphs: number;
}
export interface ProjectFile {
  project: Project;
  chapters: Chapter[];
  lastEditingPosition?: LastEditingPosition;
}
export interface ProjectSummary extends Omit<Project, "notes"> {
  totalWords: number;
  chapterCount: number;
  latest?: string;
  lastOpenedAt?: string;
  starred?: boolean;
  starredChapters?: StarredEntry[];
  deletedAt?: string;
}
export interface WritingSession {
  id: string;
  projectId: string;
  startedAt: string;
  endedAt: string;
  startWords: number;
  endWords: number;
  durationMs: number;
}
export interface DailyRecord {
  date: string;
  wordsWritten: number;
  sessionsCount: number;
  totalDurationMs: number;
}
export interface LibraryData {
  projects: ProjectSummary[];
  sessions: WritingSession[];
  dailyRecords: DailyRecord[];
}
export type SaveState = "saved" | "saving" | "unsaved" | "error";
export type Snapshot = { at: string; label: string; file: ProjectFile };
