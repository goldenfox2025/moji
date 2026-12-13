import { useEffect, useRef, useState, useMemo, type ReactNode } from "react";
import {
  ArrowDownWideNarrow,
  ChartNoAxesColumn,
  ChevronsDownUp,
  Clock3,
  Download,
  File,
  FileText,
  FileUp,
  Folder,
  FolderPlus,
  ChevronRight,
  Hash,
  Home as HomeIcon,
  NotebookPen,
  Pencil,
  Plus,
  Settings,
  SquarePen,
  ListFilter,
  FolderOpen,
  RotateCcw,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { loadProjectFile } from "../utils/storage";
import { message, useStudio } from "../store";
import {
  chapterBadge,
  chapterPreview,
  format,
  formatShortDateLabel,
  formatTimestampLabel,
  isFolderSummary,
  localDay,
  now,
  dateLabel,
  copyFile,
  importText,
  standaloneOrderMap,
  summarize,
} from "../utils/manuscript";
import { modKey, t, type Lang } from "../utils/i18n";
import type { LabelMode, ProjectFile, ProjectSummary, DailyRecord } from "../types";
import { Icon, Modal, usePref } from "./Common";
import { openContextMenu } from "./ContextMenu";

type SortKey = "order" | "updated" | "created" | "name" | "words";
function normalizeSort(raw: string): SortKey {
  if (raw === "order" || raw === "默认顺序") return "order";
  if (raw === "updated" || raw === "最近修改") return "updated";
  if (raw === "created" || raw === "创建时间") return "created";
  if (raw === "name" || raw === "按名称") return "name";
  if (raw === "words" || raw === "按字数") return "words";
  return "order";
}

type CachedChapter = {
  id: string;
  title: string;
  preview: string;
  createdAt: string;
  starred: boolean;
};
// Keep a lightweight in-memory cache of chapter titles per project so switching between
// expanded multi-chapter folders never flashes "Loading…" or jumps sidebar height.
const chapterCache = new Map<string, CachedChapter[]>();

function WritingLog({ days, total, lang }: { days: DailyRecord[]; total: number; lang: Lang }) {
  const tr = t(lang);
  const records = new Map(days.map((r) => [r.date, r]));
  const dayAgo = (n: number) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return localDay(d);
  };
  const written = (n: number) => records.get(dayAgo(n))?.wordsWritten ?? 0;
  let run = 0,
    start = written(0) ? 0 : 1;
  while (written(start + run) > 0) run++;
  const next = [1000, 5000, 10000, 30000, 50000, 100000, 200000, 500000, 1000000].find((n) => n > total);
  return (
    <section className="report">
      <h2>{tr.last30Days}</h2>
      <div className="chart">
        {Array.from({ length: 30 }, (_, i) => written(29 - i)).map((v, i, a) => (
          <div key={i} title={dayAgo(29 - i) + " · " + tr.charsUnit(format(v, lang))}>
            <div
              style={{ height: Math.max(2, (v * 100) / Math.max(...a, 1)) + "%", opacity: v ? 1 : 0.2 }}
            />
          </div>
        ))}
      </div>
      <div className="spread muted">
        <span>{dayAgo(29)}</span>
        <span>{tr.today}</span>
      </div>
      <div className="statsrow">
        <div>
          <span>{tr.totalLibraryChars}</span>
          <b>{format(total, lang)}</b>
        </div>
        <div>
          <span>{tr.streakDays}</span>
          <b>{tr.daysUnit(run)}</b>
        </div>
        <div>
          <span>{tr.totalDuration}</span>
          <b>
            {tr.minutesUnit(
              format(Math.round(days.reduce((a, r) => a + r.totalDurationMs, 0) / 60000), lang),
            )}
          </b>
        </div>
      </div>
      {next && (
        <p className="muted">{tr.nextMilestone(format(next, lang), format(next - total, lang))}</p>
      )}
      <h2>{tr.dailyRecords}</h2>
      {days.length === 0 && <p className="muted">{tr.emptyLog}</p>}
      {days.map((d) => (
        <div className="logrow" key={d.date}>
          <span>{d.date}</span>
          <span>{tr.sessionsCount(d.sessionsCount)}</span>
          <span>{tr.minutesUnit(Math.round(d.totalDurationMs / 60000))}</span>
          <strong>{tr.addedWords(format(d.wordsWritten, lang))}</strong>
        </div>
      ))}
    </section>
  );
}

type Pending = { name: string; content: string } | { backup: ProjectFile };
export function ImportFile({ lang }: { lang: Lang }) {
  const tr = t(lang);
  const [pending, setPending] = useState<Pending>();
  const busy = useStudio((s) => s.busy);
  const [split, toggle] = useState(true);
  const preview = useMemo(() => {
    if (!pending) return;
    if ("backup" in pending) return pending.backup;
    return importText(pending.content, pending.name, "novel", true);
  }, [pending]);
  async function read(file?: File) {
    if (!file) return;
    try {
      const data = await file.arrayBuffer();
      let text: string;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(data);
      } catch {
        text = new TextDecoder("gb18030", { fatal: true }).decode(data);
      }
      if (file.name.toLowerCase().endsWith(".json")) {
        setPending({ backup: copyFile(JSON.parse(text)) });
        return;
      }
      if (text.includes("\0")) throw new Error(tr.importInvalidEncoding);
      toggle(true);
      setPending({ name: file.name.replace(/\.[^.]+$/, ""), content: text });
    } catch (e) {
      useStudio.setState({ error: tr.importFailed(message(e)) });
    }
  }
  async function submit() {
    if (!pending || !preview) return;
    const file =
      "backup" in pending || (split && preview.chapters.length > 1)
        ? preview
        : importText(pending.content, pending.name, "essay");
    const s = useStudio.getState();
    if (s.file) {
      if (await s.leave(file, true)) setPending(undefined);
    } else {
      await s.create(file);
      if (useStudio.getState().file?.project.id === file.project.id) setPending(undefined);
    }
  }
  return (
    <>
      <input
        hidden
        id="importFile"
        type="file"
        accept=".txt,.json"
        onChange={(e) => {
          void read(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {pending && preview && (
        <Modal title={tr.importDoc} close={() => setPending(undefined)}>
          <p className="confirmLine">
            {tr.importCopyBefore}
            <span className="nameChip">{preview.project.name || tr.untitledDoc}</span>
            {tr.importCopyAfter}
          </p>
          {"content" in pending && preview.chapters.length > 1 && (
            <label className="row">
              <input type="checkbox" checked={split} onChange={() => toggle(!split)} />
              {tr.importSplitByHeading(preview.chapters.length)}
            </label>
          )}
          <footer>
            <button onClick={() => setPending(undefined)}>{tr.cancel}</button>
            <button className="primary" disabled={busy} onClick={() => void submit()}>
              {tr.importAndOpen}
            </button>
          </footer>
        </Modal>
      )}
    </>
  );
}
export function chooseFile() {
  document.getElementById("importFile")?.click();
}

function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(open);
  const [settled, setSettled] = useState(open);
  useEffect(() => {
    if (open) {
      setMounted(true);
      let id1 = 0;
      let id2 = 0;
      let settleTimer = 0;
      id1 = requestAnimationFrame(() => {
        id2 = requestAnimationFrame(() => {
          setShown(true);
          settleTimer = window.setTimeout(() => setSettled(true), 210);
        });
      });
      return () => {
        cancelAnimationFrame(id1);
        cancelAnimationFrame(id2);
        window.clearTimeout(settleTimer);
      };
    }
    setSettled(false);
    setShown(false);
    const tmr = window.setTimeout(() => setMounted(false), 210);
    return () => window.clearTimeout(tmr);
  }, [open]);
  if (!mounted) return null;
  return (
    <div className={"treeCollapse" + (shown ? " open" : "") + (settled ? " settled" : "")}>
      <div className="treeCollapseInner">{children}</div>
    </div>
  );
}

function OtherChapters({
  id,
  lang,
  timeMode,
  cacheVer,
  close,
  onSetLabelMode,
  onToggleStar,
  onDeleteChapter,
}: {
  id: string;
  lang: Lang;
  timeMode: boolean;
  cacheVer: number;
  close: () => void;
  onSetLabelMode: (mode: LabelMode) => void;
  onToggleStar: (chapterId: string) => void;
  onDeleteChapter: (chapterId: string, label: string) => void;
}) {
  const tr = t(lang);
  const [rows, show] = useState<CachedChapter[] | undefined>(() => chapterCache.get(id));
  const [problem, fail] = useState("");
  useEffect(() => {
    let cancelled = false;
    loadProjectFile(id)
      .then((file) => {
        const next = file.chapters.map((ch) => ({
          id: ch.id,
          title: ch.title,
          preview: chapterPreview(ch.content),
          createdAt: ch.createdAt,
          starred: !!ch.starred,
        }));
        chapterCache.set(id, next);
        if (!cancelled) show(next);
      })
      .catch((e) => {
        if (!cancelled) fail(message(e));
      });
    return () => {
      cancelled = true;
    };
  }, [id, cacheVer]);
  return (
    <div className="treeChildren previewChapters">
      <div className="chScroll">
        {rows ? (
          rows.length ? (
            rows.map((c, i) => {
            const label = c.title.trim() || c.preview || tr.untitledChapter;
            const untitled = !c.title.trim() && !c.preview;
            return (
              <div
                className={"entry" + (c.starred ? " isStarred" : "")}
                key={c.id}
                onContextMenu={(e) =>
                  openContextMenu(e, [
                    {
                      label: tr.openItem,
                      icon: <FileText />,
                      run: () => {
                        void useStudio.getState().open(id, c.id);
                        close();
                      },
                    },
                    {
                      label: tr.rename,
                      icon: <Pencil />,
                      run: () => {
                        void useStudio
                          .getState()
                          .open(id, c.id)
                          .then(() => {
                            close();
                            requestAnimationFrame(() =>
                              requestAnimationFrame(() =>
                                document.querySelector<HTMLInputElement>(".chapterTitle")?.select(),
                              ),
                            );
                          });
                      },
                    },
                    {
                      label: c.starred ? tr.unstarDoc : tr.starDoc,
                      icon: <Star />,
                      starred: c.starred,
                      run: () => onToggleStar(c.id),
                    },
                    { type: "sep" },
                    {
                      label: tr.labelIndexOption,
                      icon: <Hash />,
                      checked: !timeMode,
                      run: () => onSetLabelMode("index"),
                    },
                    {
                      label: tr.labelTimeOption,
                      icon: <Clock3 />,
                      checked: timeMode,
                      run: () => onSetLabelMode("time"),
                    },
                    { type: "sep" },
                    {
                      label: tr.deleteItem,
                      icon: <Trash2 />,
                      danger: true,
                      run: () => onDeleteChapter(c.id, label),
                    },
                  ])
                }
              >
                <button
                  className="chapter"
                  title={timeMode ? formatTimestampLabel(c.createdAt) + " · " + label : label}
                  onClick={() => {
                    void useStudio.getState().open(id, c.id);
                    close();
                  }}
                >
                  <span className="chapterNo">{chapterBadge(c, i, timeMode)}</span>
                  <b className={untitled ? "untitled" : undefined}>{label}</b>
                </button>
                <div className="entryActions">
                  <Icon
                    className={c.starred ? "starredBtn" : ""}
                    aria-pressed={c.starred}
                    label={c.starred ? tr.unstarDoc : tr.starDoc}
                    onClick={() => onToggleStar(c.id)}
                  >
                    <Star />
                  </Icon>
                </div>
              </div>
            );
            })
          ) : (
            <div className="treeEmpty">{tr.emptyProjectSide}</div>
          )
        ) : (
          <small>{problem || tr.loading}</small>
        )}
      </div>
    </div>
  );
}

type LibraryTab = "all" | "star" | "trash";
type LibraryProps = {
  lang: Lang;
  tab: LibraryTab;
  setTab: (next: LibraryTab) => void;
  standaloneLabelMode: LabelMode;
  setStandaloneLabelMode: (mode: LabelMode) => void;
  close: () => void;
  goHome: () => void;
  settings: () => void;
  create: () => void;
  createProject: () => void;
  openDialog: (name: "metadata" | "export") => void;
  add: () => void;
  searchAll: () => void;
  details: () => void;
  expanded: Set<string>;
  toggleFolder: (id: string) => void;
  openFolder: (id: string) => void;
  collapseAll: () => void;
  children: ReactNode;
};
export function Library({
  lang,
  tab,
  setTab,
  standaloneLabelMode,
  setStandaloneLabelMode,
  close,
  goHome,
  settings,
  create,
  createProject,
  openDialog,
  add,
  searchAll,
  details,
  expanded,
  toggleFolder,
  openFolder,
  collapseAll,
  children,
}: LibraryProps) {
  const tr = t(lang);
  const [filter, filtering] = useState(false);
  const {
    library,
    file,
    active: activeChapterId,
    open,
    select,
    manage,
    setLabelMode,
    toggleChapterStar,
    deleteChapterInProject,
    leave,
  } = useStudio();
  const [query, search] = useState("");
  const [trash, confirm] = useState<ProjectSummary>();
  const [removeSub, setRemoveSub] = useState<{
    projectId: string;
    chapterId: string;
    label: string;
  }>();
  const [cacheVer, bumpCache] = useState(0);
  const [log, report] = useState(false);
  const [rawSort, order] = usePref<string>("sort", "order");
  const sort = normalizeSort(rawSort);
  const standaloneTime = standaloneLabelMode === "time";
  const current = file ? summarize(file) : null;
  const live = library.projects.filter((b) => !b.deletedAt);
  const docs = current ? [current, ...live.filter((b) => b.id !== current.id)] : live;
  const persisted = current && live.find((b) => b.id === current.id);
  if (current && persisted) current.starred = persisted.starred;
  const standaloneIndex = useMemo(() => standaloneOrderMap(docs), [docs]);

  // Keep chapter cache up to date with the currently open project so switching away never flickers.
  if (file && (file.project.kind === "novel" || file.chapters.length > 1)) {
    chapterCache.set(
      file.project.id,
      file.chapters.map((ch) => ({
        id: ch.id,
        title: ch.title,
        preview: chapterPreview(ch.content),
        createdAt: ch.createdAt,
        starred: !!ch.starred,
      })),
    );
  }

  const prevChapterCount = useRef(file?.chapters.length);
  useEffect(() => {
    if (prevChapterCount.current !== file?.chapters.length) {
      prevChapterCount.current = file?.chapters.length;
      setTab("all");
      filtering(false);
      search("");
    }
  }, [file?.chapters.length, setTab]);

  const folder = isFolderSummary;
  const shown = tab === "trash" ? library.projects.filter((b) => b.deletedAt) : docs;
  const q = query.trim().toLowerCase();
  const sortTitle = {
    order: tr.sortOrder,
    updated: tr.sortUpdated,
    created: tr.sortCreated,
    name: tr.sortName,
    words: tr.sortWords,
  }[sort];
  const list = shown
    .filter(
      (b) =>
        (tab !== "star" || b.starred || !!b.starredChapters?.length) &&
        (!q ||
          [b.name, b.author, b.description, b.latest, ...(b.starredChapters?.map((c) => c.title) ?? [])]
            .join(" ")
            .toLowerCase()
            .includes(q)),
    )
    .sort(
      (a, b) =>
        Number(folder(b)) - Number(folder(a)) ||
        (sort === "name"
          ? a.name.localeCompare(b.name, lang === "en" ? "en" : "zh")
          : sort === "words"
            ? b.totalWords - a.totalWords
            : sort === "created"
              ? (b.createdAt || b.updatedAt).localeCompare(a.createdAt || a.updatedAt)
              : sort === "updated"
                ? b.updatedAt.localeCompare(a.updatedAt)
                : (a.createdAt || a.updatedAt).localeCompare(b.createdAt || b.updatedAt) ||
                  a.id.localeCompare(b.id)),
    );

  async function remove(b: ProjectSummary) {
    confirm(undefined);
    if (current?.id === b.id) {
      const next = live.find((x) => x.id !== b.id);
      if (next) await open(next.id);
      else await leave();
      if (useStudio.getState().file?.project.id === b.id) return;
    }
    if (b.deletedAt) chapterCache.delete(b.id);
    await manage(b.id, b.deletedAt ? "purge" : { deletedAt: now() });
  }
  const reset = () => {
    setTab("all");
    filtering(false);
    search("");
  };
  return (
    <aside className="pane documents">
      <div className="brand" data-tauri-drag-region>
        <img src="/studio.svg" alt="" />
        <strong>{tr.appName}</strong>
        <Icon className="compose" label={tr.newDoc} onClick={create}>
          <SquarePen />
        </Icon>
      </div>
      <div className="shortcuts">
        <button
          aria-pressed={!file && tab === "all"}
          onClick={() => {
            reset();
            goHome();
            close();
          }}
        >
          <HomeIcon />
          {tr.home}
        </button>
        <button onClick={searchAll} aria-label={tr.search}>
          <Search />
          {tr.search}
          <kbd>{modKey} K</kbd>
        </button>
        <button
          aria-pressed={tab === "star"}
          onClick={() => {
            if (tab === "star") reset();
            else {
              setTab("star");
              search("");
            }
          }}
        >
          <Star />
          {tr.starred}
        </button>
      </div>
      <div className="docFilter">
        <button className="sectionName" aria-label={tr.documents} onClick={reset}>
          {tab === "trash" ? tr.trash : tab === "star" ? tr.starredDocs : tr.documents}
        </button>
        <div className="filterActions">
          {expanded.size > 0 && tab === "all" && (
            <Icon label={tr.collapseAllFolders} onClick={collapseAll}>
              <ChevronsDownUp />
            </Icon>
          )}
          <Icon
            label={tr.filterDocs}
            aria-pressed={filter}
            onClick={() => {
              filtering(!filter);
              search("");
            }}
          >
            <Search />
          </Icon>
          <label className="sort" title={sortTitle}>
            <ArrowDownWideNarrow />
            <select aria-label={tr.sortBy} value={sort} onChange={(e) => order(e.target.value)}>
              <option value="order">{tr.sortOrder}</option>
              <option value="updated">{tr.sortUpdated}</option>
              <option value="created">{tr.sortCreated}</option>
              <option value="name">{tr.sortName}</option>
              <option value="words">{tr.sortWords}</option>
            </select>
          </label>
        </div>
        {tab === "all" ? (
          <>
            <Icon label={tr.newProject} onClick={createProject}>
              <FolderPlus />
            </Icon>
            <Icon label={tr.addDoc} onClick={create}>
              <Plus />
            </Icon>
          </>
        ) : (
          <Icon label={tr.showAllDocs} onClick={reset}>
            <X />
          </Icon>
        )}
      </div>
      {filter && (
        <label className="search">
          <Search />
          <input
            autoFocus
            aria-label={tr.searchDocs}
            placeholder={tr.searchDocs}
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (!e.nativeEvent.isComposing && e.key === "Enter" && tab !== "trash" && list[0]) {
                void open(list[0].id);
                close();
              }
              if (e.key === "Escape") {
                search("");
                e.stopPropagation();
              }
            }}
          />
          {query && (
            <Icon label={tr.clearSearch} onClick={() => search("")}>
              <X />
            </Icon>
          )}
        </label>
      )}
      <div
        className="docList"
        onContextMenu={(e) =>
          openContextMenu(e, [
            {
              label: tr.newDoc,
              keys: `${modKey} N`,
              icon: <SquarePen />,
              run: () => {
                reset();
                create();
                close();
              },
            },
            { label: tr.newProject, icon: <FolderPlus />, run: createProject },
            { label: tr.importDoc, keys: `${modKey} O`, icon: <FileUp />, run: chooseFile },
            { type: "sep" },
            {
              label: tr.labelIndexOption,
              icon: <Hash />,
              checked: !standaloneTime,
              run: () => setStandaloneLabelMode("index"),
            },
            {
              label: tr.labelTimeOption,
              icon: <Clock3 />,
              checked: standaloneTime,
              run: () => setStandaloneLabelMode("time"),
            },
            ...(expanded.size > 0
              ? [
                  { type: "sep" as const },
                  {
                    label: tr.collapseAllFolders,
                    icon: <ChevronsDownUp />,
                    run: collapseAll,
                  },
                ]
              : []),
          ])
        }
      >
        {list.map((b) => {
          const active = b.id === current?.id;
          const exists = !active || !!persisted;
          const isFolder = folder(b) && !b.deletedAt;
          const unfolded =
            isFolder && (expanded.has(b.id) || (tab === "star" && !b.starred && !!b.starredChapters?.length));
          const isTime = isFolder ? b.labelMode === "time" : standaloneTime;
          const docNumber = !isFolder && !b.deletedAt ? standaloneIndex.get(b.id) ?? 1 : 0;
          const isUntitledDoc =
            !isFolder && !b.deletedAt && b.totalWords === 0 && (b.name === tr.untitledDoc || b.name === "未命名" || b.name === "Untitled");
          const flip = () => toggleFolder(b.id);
          const Mark = isFolder ? Folder : File;
          const ensureActive = async () => {
            if (!active) await open(b.id);
          };
          const toggleStar = async () => {
            if (active && !(await useStudio.getState().save(true))) return;
            await manage(b.id, { starred: !b.starred });
          };
          return (
            <div
              key={b.id}
              className={"docItem" + (active ? " selected" : "") + (isFolder ? " folder" : "")}
            >
              <div
                className={
                  "docRow" +
                  (b.deletedAt ? " isTrash" : "") +
                  (b.starred && !b.deletedAt ? " isStarred" : "") +
                  (isFolder ? " isFolderRow" : "")
                }
                onContextMenu={(e) => {
                  if (b.deletedAt) {
                    openContextMenu(e, [
                      {
                        label: tr.restoreDoc,
                        icon: <RotateCcw />,
                        run: () => void manage(b.id, { deletedAt: undefined }),
                      },
                      { type: "sep" },
                      {
                        label: tr.deleteForever,
                        icon: <Trash2 />,
                        danger: true,
                        run: () => confirm(b),
                      },
                    ]);
                    return;
                  }
                  openContextMenu(e, [
                    ...(isFolder
                      ? [
                          {
                            label: unfolded ? tr.collapse : tr.expand,
                            icon: unfolded ? <ChevronsDownUp /> : <ChevronRight />,
                            run: flip,
                          },
                          {
                            label: tr.newPage,
                            icon: <Plus />,
                            run: () => {
                              void ensureActive().then(() => {
                                openFolder(b.id);
                                add();
                                close();
                              });
                            },
                          },
                          ...(active
                            ? [{ label: tr.searchDocChapters, icon: <ListFilter />, run: details }]
                            : []),
                        ]
                      : [
                          ...(!active
                            ? [
                                {
                                  label: tr.openItem,
                                  icon: <FileText />,
                                  run: () => {
                                    void open(b.id);
                                    close();
                                  },
                                },
                              ]
                            : []),
                          {
                            label: tr.convertToProject,
                            icon: <Plus />,
                            run: () => {
                              void ensureActive().then(() => {
                                openFolder(b.id);
                                add();
                                close();
                              });
                            },
                          },
                        ]),
                    { type: "sep" },
                    {
                      label: tr.labelIndexOption,
                      icon: <Hash />,
                      checked: !isTime,
                      run: () =>
                        isFolder ? void setLabelMode(b.id, "index") : setStandaloneLabelMode("index"),
                    },
                    {
                      label: tr.labelTimeOption,
                      icon: <Clock3 />,
                      checked: isTime,
                      run: () =>
                        isFolder ? void setLabelMode(b.id, "time") : setStandaloneLabelMode("time"),
                    },
                    { type: "sep" },
                    {
                      label: tr.renameAndInfo,
                      icon: <NotebookPen />,
                      run: () => {
                        void ensureActive().then(() => openDialog("metadata"));
                      },
                    },
                    ...(exists
                      ? [
                          {
                            label: b.starred ? tr.unstarDoc : tr.starDoc,
                            icon: <Star />,
                            starred: !!b.starred,
                            run: () => void toggleStar(),
                          },
                        ]
                      : []),
                    {
                      label: tr.exportDoc,
                      icon: <Download />,
                      run: () => {
                        void ensureActive().then(() => openDialog("export"));
                      },
                    },
                    ...(exists
                      ? [
                          { type: "sep" as const },
                          {
                            label: tr.moveToTrash,
                            icon: <Trash2 />,
                            danger: true,
                            run: () => confirm(b),
                          },
                        ]
                      : []),
                  ]);
                }}
              >
                {isFolder && (
                  <Icon
                    className={"fold" + (unfolded ? " open" : "")}
                    label={unfolded ? tr.collapseFolder(b.name) : tr.expandFolder(b.name)}
                    aria-expanded={unfolded}
                    onClick={flip}
                  >
                    <ChevronRight />
                  </Icon>
                )}
                <button
                  className="openDoc"
                  disabled={!!b.deletedAt}
                  title={
                    b.name +
                    " · " +
                    tr.charsUnit(format(b.totalWords, lang)) +
                    (exists ? " · " + dateLabel(b.deletedAt || b.updatedAt, lang) : "")
                  }
                  aria-current={active ? "page" : undefined}
                  onClick={() => {
                    if (isFolder) flip();
                    else {
                      void open(b.id);
                      close();
                    }
                  }}
                >
                  {isFolder || b.deletedAt ? (
                    <Mark />
                  ) : (
                    <span className="docNo">
                      {standaloneTime
                        ? formatShortDateLabel(b.createdAt || b.updatedAt)
                        : String(docNumber).padStart(2, "0")}
                    </span>
                  )}
                  <span className="docMetaWrap">
                    <b className={isUntitledDoc ? "untitled" : undefined}>{b.name}</b>
                  </span>
                  {isFolder && b.starred && <Star className="folderStar" />}
                  {isFolder && (
                    <span className="folderCount">
                      {tab === "star" && !b.starred && b.starredChapters?.length
                        ? b.starredChapters.length
                        : b.chapterCount}
                    </span>
                  )}
                </button>
                {(exists || isFolder) && (
                  <div className="actions">
                    {b.deletedAt ? (
                      <>
                        <Icon
                          label={tr.restoreDoc}
                          onClick={() => void manage(b.id, { deletedAt: undefined })}
                        >
                          <RotateCcw />
                        </Icon>
                        <Icon label={tr.deleteForever} onClick={() => confirm(b)}>
                          <Trash2 />
                        </Icon>
                      </>
                    ) : isFolder ? (
                      <Icon
                        label={tr.appendChapter}
                        onClick={() => {
                          void ensureActive().then(() => {
                            openFolder(b.id);
                            add();
                            close();
                          });
                        }}
                      >
                        <Plus />
                      </Icon>
                    ) : (
                      exists && (
                        <Icon
                          className={b.starred ? "starredBtn" : ""}
                          aria-pressed={!!b.starred}
                          label={b.starred ? tr.unstarDoc : tr.starDoc}
                          onClick={async () => {
                            if (active && !(await useStudio.getState().save(true))) return;
                            await manage(b.id, { starred: !b.starred });
                          }}
                        >
                          <Star />
                        </Icon>
                      )
                    )}
                  </div>
                )}
              </div>
              {tab === "star" && isFolder && !b.starred && b.starredChapters?.length ? (
                <div className="treeChildren previewChapters">
                  <div className="chScroll">
                    {b.starredChapters.map((sc) => {
                      const isCurrentEntry = active && activeChapterId === sc.id;
                      const entryLabel = sc.title || tr.untitledChapter;
                      return (
                        <div
                          className={"entry isStarred starOnly" + (isCurrentEntry ? " current" : "")}
                          key={sc.id}
                          onContextMenu={(e) =>
                            openContextMenu(e, [
                              {
                                label: tr.openItem,
                                icon: <FileText />,
                                run: () => {
                                  if (active) select(sc.id);
                                  else void open(b.id, sc.id);
                                  close();
                                },
                              },
                              {
                                label: tr.unstarDoc,
                                icon: <Star />,
                                starred: true,
                                run: () => {
                                  void toggleChapterStar(b.id, sc.id).then(() => {
                                    const cached = chapterCache.get(b.id);
                                    if (cached) {
                                      chapterCache.set(
                                        b.id,
                                        cached.map((x) => (x.id === sc.id ? { ...x, starred: false } : x)),
                                      );
                                      bumpCache((n) => n + 1);
                                    }
                                  });
                                },
                              },
                            ])
                          }
                        >
                          <button
                            className="chapter"
                            aria-current={isCurrentEntry ? "page" : undefined}
                            title={
                              isTime
                                ? formatTimestampLabel(sc.createdAt) + " · " + entryLabel
                                : entryLabel
                            }
                            onClick={() => {
                              if (active) select(sc.id);
                              else void open(b.id, sc.id);
                              close();
                            }}
                          >
                            <span className="chapterNo">
                              {chapterBadge(sc, sc.sortOrder, isTime)}
                            </span>
                            <b>{entryLabel}</b>
                          </button>
                          <div className="entryActions">
                            <Icon
                              className="starredBtn"
                              aria-pressed={true}
                              label={tr.unstarDoc}
                              onClick={() => {
                                void toggleChapterStar(b.id, sc.id).then(() => {
                                  const cached = chapterCache.get(b.id);
                                  if (cached) {
                                    chapterCache.set(
                                      b.id,
                                      cached.map((x) => (x.id === sc.id ? { ...x, starred: false } : x)),
                                    );
                                    bumpCache((n) => n + 1);
                                  }
                                });
                              }}
                            >
                              <Star />
                            </Icon>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <Collapse open={unfolded}>
                  {active ? (
                    children
                  ) : (
                    <OtherChapters
                      id={b.id}
                      lang={lang}
                      timeMode={isTime}
                      cacheVer={cacheVer}
                      close={close}
                      onSetLabelMode={(mode) => void setLabelMode(b.id, mode)}
                      onToggleStar={(chapterId) => {
                        const prev = chapterCache.get(b.id);
                        if (prev) {
                          chapterCache.set(
                            b.id,
                            prev.map((x) => (x.id === chapterId ? { ...x, starred: !x.starred } : x)),
                          );
                          bumpCache((n) => n + 1);
                        }
                        void toggleChapterStar(b.id, chapterId);
                      }}
                      onDeleteChapter={(chapterId, label) =>
                        setRemoveSub({ projectId: b.id, chapterId, label })
                      }
                    />
                  )}
                </Collapse>
              )}
            </div>
          );
        })}
        {!list.length && (
          <div className="empty">
            <FolderOpen />
            <p>
              {q
                ? tr.emptyNoMatch
                : tab === "trash"
                  ? tr.emptyTrash
                  : tab === "star"
                    ? tr.emptyStarred
                    : tr.emptyDocs}
            </p>
          </div>
        )}
      </div>
      <div className="docFoot">
        <button onClick={settings} aria-label={tr.settingsTitle} title={tr.settingsTitle}>
          <Settings />
          {tr.settingsBtn}
        </button>
        <Icon label={tr.activityLog} onClick={() => report(true)}>
          <ChartNoAxesColumn />
        </Icon>
        <Icon
          label={tr.trash}
          aria-pressed={tab === "trash"}
          onClick={() => {
            search("");
            setTab(tab === "trash" ? "all" : "trash");
          }}
        >
          <Trash2 />
        </Icon>
      </div>
      {log && (
        <Modal title={tr.activityLog} close={() => report(false)} wide>
          <WritingLog
            days={library.dailyRecords}
            total={docs.reduce((a, b) => a + b.totalWords, 0)}
            lang={lang}
          />
        </Modal>
      )}
      {trash && (
        <Modal
          title={trash.deletedAt ? tr.purgeConfirmTitle : tr.trashConfirmTitle}
          close={() => confirm(undefined)}
        >
          <p className="confirmLine">
            <span className="nameChip">{trash.name}</span>
            {trash.deletedAt ? tr.purgeConfirmAfter : tr.trashConfirmAfter}
          </p>
          <footer>
            <button data-initial onClick={() => confirm(undefined)}>
              {tr.cancel}
            </button>
            <button className="danger" onClick={() => void remove(trash)}>
              {trash.deletedAt ? tr.deleteForever : tr.trashConfirmBtn}
            </button>
          </footer>
        </Modal>
      )}
      {removeSub && (
        <Modal title={tr.deleteChapterTitle} close={() => setRemoveSub(undefined)}>
          <p className="confirmLine">
            {tr.deleteChapterBefore}
            <span className="nameChip">{removeSub.label}</span>
            {tr.deleteChapterAfter}
          </p>
          <footer>
            <button data-initial onClick={() => setRemoveSub(undefined)}>
              {tr.cancel}
            </button>
            <button
              className="danger"
              onClick={() => {
                const target = removeSub;
                setRemoveSub(undefined);
                void deleteChapterInProject(target.projectId, target.chapterId).then((ok) => {
                  if (ok) {
                    const prev = chapterCache.get(target.projectId);
                    if (prev) {
                      chapterCache.set(
                        target.projectId,
                        prev.filter((c) => c.id !== target.chapterId),
                      );
                    }
                    bumpCache((n) => n + 1);
                  }
                });
              }}
            >
              {tr.deleteChapter}
            </button>
          </footer>
        </Modal>
      )}
    </aside>
  );
}
