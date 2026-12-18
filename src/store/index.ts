import { create } from "zustand";
import type {
  Chapter,
  LabelMode,
  LibraryData,
  ProjectFile,
  Project,
  ProjectSummary,
  SaveState,
  WritingSession,
} from "../types";
import { now, uid, summarize, localDay, newChapter, newFile, splitDocument } from "../utils/manuscript";
import { moveItem } from "../utils/ordering";
import { t } from "../utils/i18n";
import * as disk from "../utils/storage";

type Session = { start: string; startWords: number };
interface State {
  library: LibraryData;
  ready: boolean;
  busy: boolean;
  file: ProjectFile | null;
  active: string;
  session: Session | null;
  saveState: SaveState;
  error: string;
  notice: string;
  path: string;
  load: (resume?: boolean) => Promise<void>;
  blank: () => Promise<void>;
  createDoc: () => Promise<void>;
  createProject: (name: string, labelMode?: LabelMode) => Promise<boolean>;
  open: (id: string, chapter?: string) => Promise<void>;
  create: (file: ProjectFile) => Promise<void>;
  manage: (
    id: string,
    patch: Partial<Pick<ProjectSummary, "deletedAt" | "starred">> | "purge",
  ) => Promise<void>;
  setLabelMode: (id: string, mode: LabelMode) => Promise<void>;
  toggleChapterStar: (projectId: string, chapterId: string) => Promise<void>;
  deleteChapterInProject: (projectId: string, chapterId: string) => Promise<boolean>;
  edit: (patch: Partial<Project>) => void;
  change: (id: string, patch: Partial<Chapter>) => void;
  select: (id: string) => void;
  position: (id: string, offset: number) => void;
  scroll: (id: string, top: number) => void;
  add: () => void;
  split: (offset: number) => boolean;
  flushBrowser: () => boolean;
  currentDraft: () => ProjectFile;
  cut: (id: string) => void;
  restoreChapter: (chapter: Chapter) => void;
  move: (id: string, to: number, timeline: boolean) => void;
  save: (force?: boolean) => Promise<boolean>;
  saveView: () => Promise<void>;
  checkpoint: () => Promise<void>;
  leave: (next?: ProjectFile, persistNext?: boolean) => Promise<boolean>;
  notify: (msg: string) => void;
}
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
let queue: Promise<unknown> = Promise.resolve();
function serialize<T>(action: () => Promise<T>) {
  const result = queue.then(action, action);
  queue = result.catch(() => {});
  return result;
}
function withSummary(lib: LibraryData, file: ProjectFile): LibraryData {
  const summary = summarize(file);
  return {
    ...lib,
    projects: [
      { ...lib.projects.find((p) => p.id === summary.id), ...summary, lastOpenedAt: now() },
      ...lib.projects.filter((p) => p.id !== summary.id),
    ],
  };
}
function recordSession(lib: LibraryData, file: ProjectFile, s: Session): LibraryData {
  const endWords = summarize(file).totalWords;
  const delta = Math.max(0, endWords - s.startWords);
  const durationMs = Date.now() - Date.parse(s.start);
  if (!delta && durationMs < 15000) return lib;
  const session: WritingSession = {
    id: uid(),
    projectId: file.project.id,
    startedAt: s.start,
    endedAt: now(),
    durationMs,
    startWords: s.startWords,
    endWords,
  };
  const date = localDay();
  const day = lib.dailyRecords.find((r) => r.date === date);
  return {
    ...lib,
    sessions: [session, ...lib.sessions],
    dailyRecords: [
      {
        date,
        wordsWritten: (day?.wordsWritten ?? 0) + delta,
        sessionsCount: (day?.sessionsCount ?? 0) + 1,
        totalDurationMs: (day?.totalDurationMs ?? 0) + durationMs,
      },
      ...lib.dailyRecords.filter((r) => r.date !== date),
    ],
  };
}
const order = (arr: Chapter[]) => arr.map((c, i) => (c.sortOrder === i ? c : { ...c, sortOrder: i }));
export const useStudio = create<State>((set, get) => {
  let dirty = false;
  let viewDirty = false;
  let viewTimer: ReturnType<typeof setTimeout> | null = null;
  let baseline: ProjectFile | null = null;
  let cursors = new Map<string, number>();
  let scrolls = new Map<string, number>();
  function clearViewTimer() {
    if (viewTimer !== null) {
      clearTimeout(viewTimer);
      viewTimer = null;
    }
  }
  function markViewDirty() {
    viewDirty = true;
    clearViewTimer();
    viewTimer = setTimeout(() => {
      viewTimer = null;
      void get().saveView();
    }, 550);
  }
  function changed(file: ProjectFile) {
    dirty = true;
    clearViewTimer();
    set({ file: { ...file, project: { ...file.project, updatedAt: now() } }, saveState: "unsaved" });
  }
  function protectRevision(file: ProjectFile, label: string) {
    const snapshot = capture(file);
    void serialize(() => disk.backup(snapshot, label))
      .then(() => {
        lastBackup = Date.now();
      })
      .catch(() => get().notify(t().backupFailed));
  }
  async function protect(fn: () => Promise<void>) {
    if (get().busy) return;
    set({ busy: true, error: "" });
    try {
      await fn();
    } catch (e) {
      set({ error: message(e) });
    } finally {
      set({ busy: false });
    }
  }
  function separate(file: ProjectFile): ProjectFile {
    if (file.project.kind !== "essay") return file;
    // "novel" and "essay" are legacy file flags for chaptered and single documents.
    return {
      ...file,
      project: { ...file.project, kind: "novel" },
      chapters: file.chapters.map((c) => ({
        ...c,
        title: c.title === "正文" || c.title === "Body" ? "" : c.title,
      })),
    };
  }
  function untouched() {
    const { file, library } = get();
    return !!file && !dirty && !library.projects.some((p) => p.id === file.project.id);
  }
  async function start(file: ProjectFile) {
    const active =
      file.chapters.find((c) => c.id === file.lastEditingPosition?.chapterId)?.id ??
      file.chapters[0]?.id ??
      "";
    const path = await disk.projectPath(file.project.id);
    cursors = new Map(file.chapters.map((c) => [c.id, c.cursor ?? 1]));
    scrolls = new Map();
    for (const c of file.chapters) {
      if (typeof c.scroll === "number" && Number.isFinite(c.scroll)) scrolls.set(c.id, Math.max(0, Math.round(c.scroll)));
    }
    if (active && file.lastEditingPosition?.chapterId === active) {
      cursors.set(active, file.lastEditingPosition.cursorPosition);
      if (typeof file.lastEditingPosition.scrollTop === "number" && Number.isFinite(file.lastEditingPosition.scrollTop))
        scrolls.set(active, Math.max(0, Math.round(file.lastEditingPosition.scrollTop)));
    }
    const lib = get().library.projects;
    const inLibrary = lib.some((p) => p.id === file.project.id);
    baseline = inLibrary ? file : null;
    lastBackup = 0;
    dirty = false;
    viewDirty = false;
    clearViewTimer();
    set({
      file,
      active,
      path,
      session: { start: now(), startWords: summarize(file).totalWords },
      saveState: "saved",
      notice: "",
    });
    if (inLibrary && lib.find((p) => !p.deletedAt)?.id !== file.project.id) markViewDirty();
  }
  function capture(file: ProjectFile): ProjectFile {
    const { active } = get();
    return {
      ...file,
      chapters: file.chapters.map((c) => {
        const cursor = cursors.get(c.id) ?? 1;
        const hasScroll = scrolls.has(c.id);
        const scroll = hasScroll ? scrolls.get(c.id) : c.scroll;
        if ((c.cursor ?? 1) === cursor && c.scroll === scroll) return c;
        return { ...c, cursor, ...(scroll !== undefined ? { scroll } : {}) };
      }),
      lastEditingPosition: active
        ? {
            chapterId: active,
            cursorPosition: cursors.get(active) ?? 1,
            ...(scrolls.has(active) ? { scrollTop: scrolls.get(active) } : {}),
          }
        : undefined,
    };
  }
  let lastBackup = 0;
  return {
    library: { projects: [], dailyRecords: [], sessions: [] },
    ready: false,
    busy: false,
    error: "",
    notice: "",
    path: "",
    file: null,
    active: "",
    session: null,
    saveState: "saved",
    notify: (notice) => set({ notice }),
    load: (resume = false) =>
      protect(async () => {
        const library = await disk.loadLibraryData();
        set({ library });
        if (resume) {
          const recent = library.projects.find((p) => !p.deletedAt);
          if (recent) {
            try {
              await start(await disk.loadProjectFile(recent.id));
            } catch (e) {
              set({ error: message(e) });
            }
          }
        }
        set({ ready: true });
      }),
    blank: async () => {
      if (get().busy || untouched()) return;
      const next = newFile("", "essay");
      if (get().file) await get().leave(next);
      else await protect(() => start(next));
    },
    createDoc: async () => {
      if (get().busy) return;
      const next = newFile("", "essay");
      if (get().file) await get().leave(next, true);
      else await get().create(next);
    },
    createProject: async (name, labelMode = "index") => {
      if (get().busy) return false;
      const next = newFile(name, "novel");
      if (labelMode === "time") next.project.labelMode = "time";
      if (get().file) return await get().leave(next, true);
      await get().create(next);
      return get().file?.project.id === next.project.id;
    },
    open: async (id, chapter) => {
      if (get().busy) return;
      if (get().file?.project.id === id) {
        if (chapter) get().select(chapter);
        return;
      }
      try {
        const next = await disk.loadProjectFile(id);
        const requested = chapter && next.chapters.find((c) => c.id === chapter);
        if (requested)
          next.lastEditingPosition = {
            chapterId: requested.id,
            cursorPosition: requested.cursor ?? 1,
            ...(typeof requested.scroll === "number" ? { scrollTop: requested.scroll } : {}),
          };
        if (get().file) await get().leave(next);
        else await protect(() => start(next));
      } catch (e) {
        set({ error: message(e) });
      }
    },
    create: (file) =>
      protect(async () => {
        if (get().file) throw new Error(t().saveBeforeCreate);
        await disk.saveProjectFile(file);
        const library = withSummary(get().library, file);
        await disk.saveLibraryData(library);
        set({ library });
        await start(file);
      }),
    manage: (id, patch) =>
      protect(async () => {
        const lib = get().library;
        const library =
          patch === "purge"
            ? {
                ...lib,
                projects: lib.projects.filter((p) => p.id !== id),
                sessions: lib.sessions.filter((s) => s.projectId !== id),
              }
            : { ...lib, projects: lib.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
        if (patch === "purge") await disk.deleteProjectFile(id);
        await disk.saveLibraryData(library);
        set({ library });
      }),
    setLabelMode: async (id, mode) => {
      const { file } = get();
      const nextMode = mode === "time" ? "time" : undefined;
      if (file?.project.id === id) {
        if ((file.project.labelMode === "time" ? "time" : undefined) === nextMode) return;
        get().edit({ labelMode: nextMode });
        if (get().library.projects.some((p) => p.id === id)) void get().save(true);
        return;
      }
      await protect(async () => {
        const loaded = await disk.loadProjectFile(id);
        const updated: ProjectFile = {
          ...loaded,
          project: { ...loaded.project, labelMode: nextMode },
        };
        await disk.saveProjectFile(updated);
        const lib = get().library;
        const library: LibraryData = {
          ...lib,
          projects: lib.projects.map((p) => (p.id === id ? { ...p, labelMode: nextMode } : p)),
        };
        await disk.saveLibraryData(library);
        set({ library });
      });
    },
    toggleChapterStar: async (projectId, chapterId) => {
      const { file } = get();
      if (file?.project.id === projectId) {
        const hit = file.chapters.find((c) => c.id === chapterId);
        if (!hit) return;
        get().change(chapterId, { starred: hit.starred ? undefined : true });
        void get().save(true);
        return;
      }
      await protect(async () => {
        const loaded = await disk.loadProjectFile(projectId);
        const hit = loaded.chapters.find((c) => c.id === chapterId);
        if (!hit) return;
        const updated: ProjectFile = {
          ...loaded,
          chapters: loaded.chapters.map((c) =>
            c.id === chapterId ? { ...c, starred: c.starred ? undefined : true } : c,
          ),
        };
        await disk.saveProjectFile(updated);
        const summary = summarize(updated);
        const lib = get().library;
        const library: LibraryData = {
          ...lib,
          projects: lib.projects.map((p) =>
            p.id === projectId ? { ...p, starredChapters: summary.starredChapters } : p,
          ),
        };
        await disk.saveLibraryData(library);
        set({ library });
      });
    },
    deleteChapterInProject: async (projectId, chapterId) => {
      const { file } = get();
      if (file?.project.id === projectId) {
        if (file.project.kind === "essay" && file.chapters.length <= 1) return false;
        get().cut(chapterId);
        return true;
      }
      let removed = false;
      await protect(async () => {
        const loaded = await disk.loadProjectFile(projectId);
        if (loaded.project.kind === "essay" && loaded.chapters.length <= 1) return;
        const idx = loaded.chapters.findIndex((c) => c.id === chapterId);
        if (idx < 0) return;
        await disk.backup(loaded, t().labelBeforeDelete).catch(() => get().notify(t().backupFailed));
        const chs = order(loaded.chapters.filter((c) => c.id !== chapterId));
        const nextActive =
          loaded.lastEditingPosition?.chapterId === chapterId
            ? chs[Math.min(idx, chs.length - 1)]
            : null;
        const updated: ProjectFile = {
          ...loaded,
          project: { ...loaded.project, updatedAt: now() },
          chapters: chs,
          ...(loaded.lastEditingPosition?.chapterId === chapterId
            ? {
                lastEditingPosition: nextActive
                  ? {
                      chapterId: nextActive.id,
                      cursorPosition: nextActive.cursor ?? 1,
                    }
                  : undefined,
              }
            : {}),
        };
        await disk.saveProjectFile(updated);
        const summary = summarize(updated);
        const lib = get().library;
        const library: LibraryData = {
          ...lib,
          projects: lib.projects.map((p) => (p.id === projectId ? { ...p, ...summary } : p)),
        };
        await disk.saveLibraryData(library);
        set({ library });
        removed = true;
      });
      return removed;
    },
    edit: (patch) => {
      const { file } = get();
      if (file) changed({ ...file, project: { ...file.project, ...patch } });
    },
    change: (id, patch) => {
      const { file } = get();
      if (!file) return;
      const old = file.chapters.find((c) => c.id === id);
      if (!old) return;
      const c = { ...old, ...patch, updatedAt: now() };
      changed({ ...file, chapters: file.chapters.map((x) => (x.id === id ? c : x)) });
    },
    position: (id, n) => {
      if (cursors.get(id) === n) return;
      cursors.set(id, n);
      if (get().file && !untouched()) markViewDirty();
    },
    scroll: (id, top) => {
      const rounded = Math.max(0, Math.round(top));
      if (scrolls.get(id) === rounded) return;
      scrolls.set(id, rounded);
      if (get().file && !untouched()) markViewDirty();
    },
    select: (id) => {
      const { file, active } = get();
      if (!file || active === id || !file.chapters.some((c) => c.id === id)) return;
      set({ active: id, file: capture(file) });
      if (!untouched()) markViewDirty();
    },
    add: () => {
      const { file } = get();
      if (!file) return;
      const ch = newChapter(file.project.id, file.chapters.length, "");
      ch.timelineOrder = Math.max(-1, ...file.chapters.map((c) => c.timelineOrder)) + 1;
      const captured = separate(capture(file));
      cursors.set(ch.id, 1);
      scrolls.set(ch.id, 0);
      changed({ ...captured, chapters: [...captured.chapters, ch] });
      set({ active: ch.id });
    },
    split: (offset) => {
      const { file, active, notify } = get();
      if (!file) return false;
      const i = file.chapters.findIndex((c) => c.id === active);
      const ch = file.chapters[i];
      if (!ch) return false;
      const parts = splitDocument(ch.content, offset);
      if (!parts) {
        notify(t().splitCursorHint);
        return false;
      }
      protectRevision(file, t().labelBeforeSplit);
      const captured = separate(capture(file));
      const next = newChapter(ch.projectId, i + 1, "");
      next.content = parts[1];
      captured.chapters.splice(
        i,
        1,
        { ...captured.chapters[i], content: parts[0], updatedAt: now() },
        next,
      );
      cursors.set(ch.id, offset);
      cursors.set(next.id, 1);
      scrolls.set(next.id, 0);
      changed({ ...captured, chapters: order(captured.chapters) });
      set({ active: next.id });
      return true;
    },
    cut: (id) => {
      const { file, active } = get();
      if (!file || (file.project.kind === "essay" && file.chapters.length <= 1)) return;
      const chs = order(file.chapters.filter((c) => c.id !== id));
      const i = file.chapters.findIndex((c) => c.id === id);
      if (i < 0) return;
      protectRevision(file, t().labelBeforeDelete);
      changed({ ...file, chapters: chs });
      if (active === id) set({ active: chs[Math.min(i, chs.length - 1)]?.id ?? "" });
    },
    restoreChapter: (c) => {
      const { file } = get();
      if (!file || file.chapters.some((x) => x.id === c.id)) return;
      const chapters = [...file.chapters];
      chapters.splice(c.sortOrder, 0, c);
      changed({ ...file, chapters: order(chapters) });
      set({ active: c.id });
    },
    move: (id, to, timeline) => {
      const { file } = get();
      if (!file) return;
      const list = timeline
        ? [...file.chapters].sort((a, b) => a.timelineOrder - b.timelineOrder || a.sortOrder - b.sortOrder)
        : file.chapters;
      const reordered = moveItem(
        list,
        list.findIndex((c) => c.id === id),
        to,
      );
      if (list === reordered) return;
      const times = new Map(reordered.map((c, i) => [c.id, i]));
      changed({
        ...file,
        chapters: timeline
          ? file.chapters.map((c) => (times.has(c.id) ? { ...c, timelineOrder: times.get(c.id)! } : c))
          : order(reordered),
      });
    },
    currentDraft: () => {
      const file = get().file;
      if (!file) throw new Error(t().noOpenDoc);
      return capture(file);
    },
    flushBrowser: () => {
      const { file, library } = get();
      if (!file || untouched()) return true;
      const payload = capture(file);
      try {
        disk.saveBrowserCopy(payload, withSummary(library, payload));
        return true;
      } catch {
        return false;
      }
    },
    save: (force = false) =>
      serialize(async () => {
        const { file, library } = get();
        if (!file || (!dirty && !force)) return true;
        clearViewTimer();
        const payload = capture(file);
        set({ saveState: "saving" });
        try {
          if (dirty && baseline && Date.now() - lastBackup >= 600000) {
            try {
              await disk.backup(baseline, t().labelAutoBackup);
              lastBackup = Date.now();
            } catch {
              get().notify(t().autoBackupFailed);
            }
          }
          await disk.saveProjectFile(payload);
          const updated = withSummary(library, payload);
          await disk.saveLibraryData(updated);
          baseline = payload;
          // Do not replace the live document with an earlier, slower disk write.
          dirty = get().file?.project !== file.project;
          if (!dirty) viewDirty = false;
          set({ library: updated, saveState: dirty ? "unsaved" : "saved", error: "" });
          return true;
        } catch (e) {
          set({
            saveState: "error",
            error: t().saveFailedDetail(message(e)),
          });
          return false;
        }
      }),
    saveView: () =>
      serialize(async () => {
        const { file, library } = get();
        if (
          !file ||
          untouched() ||
          dirty ||
          !viewDirty ||
          !library.projects.some((p) => p.id === file.project.id && !p.deletedAt)
        )
          return;
        clearViewTimer();
        const payload = capture(file);
        try {
          await disk.saveProjectFile(payload);
          const updated = withSummary(get().library, payload);
          await disk.saveLibraryData(updated);
          if (get().file?.project === file.project) {
            baseline = payload;
            viewDirty = false;
            set({ library: updated });
          }
        } catch {
          /* Ignore silent view-position write errors; next edit/leave will retry. */
        }
      }),
    checkpoint: async () => {
      if (!(await get().save(true))) return;
      await serialize(async () => {
        try {
          await disk.backup(baseline!, t().labelManualSnapshot);
          get().notify(t().snapshotSaved);
        } catch (e) {
          set({ error: message(e) });
        }
      });
    },
    leave: async (next, persistNext = false) => {
      if (get().busy) return false;
      clearViewTimer();
      set({ busy: true });
      try {
        const persist = async (lib: LibraryData) => {
          if (!next || !persistNext) return lib;
          await disk.saveProjectFile(next);
          const withNew = withSummary(lib, next);
          await disk.saveLibraryData(withNew);
          return withNew;
        };
        if (untouched()) {
          if (next) {
            const updated = await persist(get().library);
            if (persistNext) set({ library: updated });
            await start(next);
          } else set({ file: null, active: "", session: null });
          return true;
        }
        if (!(await get().save(true)) || dirty) return false;
        const { library, file, session } = get();
        if (!file || !session) return true;
        let updated = recordSession(library, file, session);
        await disk.saveLibraryData(updated);
        if (dirty) return false;
        if (next) {
          updated = await persist(updated);
          set({ library: updated });
          await start(next);
          return true;
        }
        lastBackup = 0;
        baseline = null;
        const count = Math.max(0, summarize(file).totalWords - session.startWords);
        set({
          file: null,
          session: null,
          active: "",
          library: updated,
          error: "",
          notice: count ? t().sessionAdded(count) : "",
        });
        return true;
      } catch (e) {
        set({ error: message(e) });
        return false;
      } finally {
        set({ busy: false });
      }
    },
  };
});
