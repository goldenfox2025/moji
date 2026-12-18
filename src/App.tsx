import { useState, useEffect, useRef, useCallback, useLayoutEffect, type CSSProperties } from "react";
import {
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Plus,
  Folder,
  FolderPlus,
  SquarePen,
  FileUp,
  Check,
  CircleAlert,
  Clock3,
  SquareTerminal,
  Download,
  Ellipsis,
  Globe,
  Hash,
  History,
  Keyboard,
  Loader2,
  Maximize,
  Maximize2,
  Minimize,
  Minimize2,
  Minus,
  NotebookPen,
  PanelLeft,
  Save,
  Search,
  Scissors,
  Settings2,
  X,
} from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Editor as Tip } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { useStudio } from "./store";
import { Library, ImportFile, chooseFile } from "./components/Library";
import { Home } from "./components/Home";
import { ChapterList } from "./components/ChapterList";
import {
  useCustomFrame,
  useFullscreen,
  useMacOverlay,
  WindowControls,
  useVisits,
} from "./components/Desktop";
import { CommandPalette } from "./components/CommandPalette";
import { Editor, Tools, CursorLocation } from "./components/Editor";
import { ContextMenuHost } from "./components/ContextMenu";
import { Dialogs, type DialogName } from "./components/Dialogs";
import {
  defaults,
  resolvePref,
  Settings,
  Icon,
  useHotkey,
  usePref,
  type Pref,
} from "./components/Common";
import { chapterLabel, format, localDay, draftName, standaloneOrderMap, summarize } from "./utils/manuscript";
import { getChapterStats } from "./utils/wordCount";
import {
  fullscreenKey,
  modKey,
  quickFontLabels,
  setActiveLang,
  shiftKey,
  t,
} from "./utils/i18n";
import type { Chapter, LabelMode } from "./types";

function useLifecycle() {
  const load = useStudio((s) => s.load);
  const file = useStudio((s) => s.file);
  const state = useStudio((s) => s.saveState);
  useEffect(() => {
    void load(true);
  }, [load]);
  useEffect(() => {
    if (!file || state !== "unsaved") return;
    const id = setTimeout(() => void useStudio.getState().save(), 750);
    return () => clearTimeout(id);
  }, [file, state]);
  useEffect(() => {
    const save = () => {
      const s = useStudio.getState();
      if (!s.file || s.busy) return;
      if (s.saveState === "unsaved") void s.save();
      else void s.saveView();
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") save();
    };
    const id = setInterval(save, 6500);
    window.addEventListener("blur", save);
    document.addEventListener("visibilitychange", onHidden);
    const exit = (e: BeforeUnloadEvent) => {
      const s = useStudio.getState();
      if (!isTauri() && s.file && !s.flushBrowser()) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", exit);
    const guardReload = (e: KeyboardEvent) => {
      if (isTauri() && (e.key === "F5" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r")))
        e.preventDefault();
    };
    window.addEventListener("keydown", guardReload);
    let closing = false;
    const windowRef = isTauri() ? getCurrentWindow() : null;
    const unsub = windowRef?.onCloseRequested(async (e) => {
      e.preventDefault();
      if (closing) return;
      closing = true;
      try {
        const s = useStudio.getState();
        if (!s.busy && (!s.file || (await s.leave()))) await windowRef.destroy();
      } finally {
        closing = false;
      }
    });
    return () => {
      clearInterval(id);
      window.removeEventListener("blur", save);
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("beforeunload", exit);
      window.removeEventListener("keydown", guardReload);
      void unsub?.then((fn) => fn());
    };
  }, []);
}

function Desk({
  pref,
  setPref,
  settings,
  custom,
  macOverlay,
  fs,
  revealed,
  visits,
  expanded,
  toggleFolder,
  openFolder,
  collapseAll,
}: {
  pref: Pref;
  setPref: (v: Pref) => void;
  settings: () => void;
  custom: boolean;
  macOverlay: boolean;
  fs: ReturnType<typeof useFullscreen>;
  revealed: boolean;
  visits: ReturnType<typeof useVisits>;
  expanded: Set<string>;
  toggleFolder: (id: string) => void;
  openFolder: (id: string) => void;
  collapseAll: () => void;
}) {
  const tr = t(pref.lang);
  const {
    file,
    active,
    session,
    saveState,
    edit,
    add,
    split,
    save,
    leave,
    select,
    restoreChapter,
    library,
    path,
  } = useStudio();
  const f = file,
    book = f?.project ?? null,
    single = !book || book.kind === "essay",
    timeMode = single ? pref.standaloneLabelMode === "time" : book.labelMode === "time";
  const setStandaloneLabelMode = useCallback(
    (mode: LabelMode) => {
      if (pref.standaloneLabelMode !== mode) setPref({ ...pref, standaloneLabelMode: mode });
    },
    [pref, setPref],
  );
  const liveDocs = library.projects.filter((b) => !b.deletedAt);
  const standaloneIdx =
    f && book && single
      ? standaloneOrderMap([summarize(f), ...liveDocs.filter((b) => b.id !== book.id)]).get(book.id) ?? 1
      : undefined;
  const ch = f ? (f.chapters.find((c) => c.id === active) ?? f.chapters[0]) : null;
  const [side, panel] = useState<"docs" | "chapters">("docs");
  const [libTab, setLibTab] = useState<"all" | "star" | "trash">("all");
  const [formats, formatting] = useState(false);
  const formatRef = useRef<HTMLDivElement>(null);
  const [left, setLeft] = usePref("directory", true);
  const [savedSideWidth, setSavedSideWidth] = usePref<number>("sideWidth", 256);
  const clampSideWidth = useCallback(
    (w: number) => Math.round(Math.max(200, Math.min(440, Math.max(220, innerWidth - 420), w))),
    [],
  );
  const effectiveSideWidth = clampSideWidth(typeof savedSideWidth === "number" ? savedSideWidth : 256);
  const deskRef = useRef<HTMLDivElement>(null);
  const navFrameRef = useRef<HTMLDivElement>(null);
  const [resizingSide, setResizingSide] = useState(false);
  const [zen, focus] = useState(false);
  const zenEnteredFsRef = useRef(false);
  const [typing, setTyping] = useState(false);
  const typingTimer = useRef<number>();
  const [narrow, resize] = useState(innerWidth < 1100);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMounted, setDrawerMounted] = useState(false);
  const [drawerShown, setDrawerShown] = useState(false);
  const [dialog, show] = useState<DialogName>();
  const [palette, command] = useState(false);
  const [menu, toggle] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [find, search] = useState<string | null>(null);
  const [ed, ready] = useState<Tip | null>(null);
  const [undo, recover] = useState<Chapter>();

  const setFullscreen = fs.setFullscreen;
  const exitZen = useCallback(() => {
    focus(false);
    if (zenEnteredFsRef.current) {
      zenEnteredFsRef.current = false;
      void setFullscreen(false);
    }
  }, [setFullscreen]);

  const bookId = book?.id ?? "";
  // Reset only transient per-project overlays without unmounting <Desk> (prevents project-switch flicker).
  useEffect(() => {
    search(null);
    toggle(false);
    formatting(false);
    recover(undefined);
    panel("docs");
    if (!bookId) exitZen();
  }, [bookId, exitZen]);
  useEffect(() => {
    if (!fs.fullscreen) zenEnteredFsRef.current = false;
  }, [fs.fullscreen]);

  const onTyping = useCallback(() => {
    setTyping(true);
    window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => setTyping(false), 2400);
  }, []);

  useEffect(() => {
    const wake = () => {
      if (typingTimer.current) {
        window.clearTimeout(typingTimer.current);
        typingTimer.current = undefined;
      }
      setTyping(false);
    };
    window.addEventListener("pointermove", wake, { passive: true });
    window.addEventListener("pointerdown", wake, { passive: true });
    return () => {
      window.clearTimeout(typingTimer.current);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
    };
  }, []);

  const toggleLanguage = () => {
    toggle(false);
    setPref({ ...pref, lang: pref.lang === "zh" ? "en" : "zh" });
  };
  const toggleLabelMode = () => {
    toggle(false);
    const next: LabelMode = timeMode ? "index" : "time";
    if (single) setStandaloneLabelMode(next);
    else edit({ labelMode: next });
  };
  const flipLeft = () => (narrow ? setDrawerOpen((v) => !v) : setLeft(!left));
  const switchFocus = () => {
    setDrawerOpen(false);
    if (zen) {
      exitZen();
    } else {
      focus(true);
      if (pref.zenFullscreen && isTauri() && !fs.fullscreen) {
        zenEnteredFsRef.current = true;
        void fs.setFullscreen(true);
      }
    }
    ed?.commands.focus();
  };
  const go = useCallback(
    (id: string, q?: string) => {
      const same = useStudio.getState().active === id;
      select(id);
      setDrawerOpen(false);
      search(q ?? null);
      if (same && !q && ed && !ed.isDestroyed) ed.view.focus();
    },
    [select, ed],
  );
  const newDraft = async () => {
    setDrawerOpen(false);
    toggle(false);
    setLibTab("all");
    await useStudio.getState().createDoc();
    if (ed && !ed.isDestroyed) ed.commands.focus();
  };
  const goHome = () => {
    setDrawerOpen(false);
    toggle(false);
    if (useStudio.getState().file) void leave();
  };
  const openTrashInSidebar = () => {
    panel("docs");
    setLibTab("trash");
    if (narrow) setDrawerOpen(true);
    else setLeft(true);
  };
  const browse = () => {
    panel("docs");
    if (narrow) setDrawerOpen(true);
    else setLeft(true);
  };
  const showChapters = () => {
    panel("docs");
    if (!narrow) setLeft(true);
  };
  const create = () => {
    toggle(false);
    showChapters();
    add();
    setDrawerOpen(false);
    search(null);
  };
  const syncCaret = () => {
    if (!ed || ed.isDestroyed || !ed.view.hasFocus() || ed.view.composing) return;
    const { view, state } = ed;
    const range = window.getSelection();
    if (
      !range?.anchorNode ||
      !range.focusNode ||
      !view.dom.contains(range.anchorNode) ||
      !view.dom.contains(range.focusNode)
    )
      return;
    const anchor = view.posAtDOM(range.anchorNode, range.anchorOffset);
    const head = view.posAtDOM(range.focusNode, range.focusOffset);
    if (anchor < 0 || head < 0 || (anchor === state.selection.anchor && head === state.selection.head))
      return;
    const selection = TextSelection.between(state.doc.resolve(anchor), state.doc.resolve(head));
    view.dispatch(state.tr.setSelection(selection));
  };
  const divide = () => {
    toggle(false);
    if (ed && !ed.isDestroyed && split(ed.state.selection.from)) {
      showChapters();
      setDrawerOpen(false);
      search(null);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".chapterTitle")?.select()),
      );
    }
  };

  const startResizeSide = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || narrow || !directory) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startW = navFrameRef.current?.getBoundingClientRect().width || effectiveSideWidth;
    let latest = Math.round(startW);
    let done = false;
    setResizingSide(true);
    const onMove = (ev: PointerEvent) => {
      latest = clampSideWidth(startW + (ev.clientX - startX));
      deskRef.current?.style.setProperty("--sideWidth", latest + "px");
    };
    const finish = () => {
      if (done) return;
      done = true;
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("pointercancel", finish);
      handle.removeEventListener("lostpointercapture", finish);
      if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
      setResizingSide(false);
      deskRef.current?.style.setProperty("--sideWidth", latest + "px");
      if (latest !== savedSideWidth) setSavedSideWidth(latest);
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", finish);
    handle.addEventListener("pointercancel", finish);
    handle.addEventListener("lostpointercapture", finish);
  };

  const today = library.dailyRecords.find((r) => r.date === localDay())?.wordsWritten ?? 0;
  const total = f ? f.chapters.reduce((sum, c) => sum + getChapterStats(c).totalChars, 0) : 0;
  const libraryTotal = liveDocs.reduce((sum, b) => sum + b.totalWords, 0);
  const current = f ? total - (session?.startWords ?? 0) : 0;
  const displayed = today + Math.max(0, current);
  const directory = !zen && (narrow ? drawerOpen : left);
  useEffect(() => {
    const frame = navFrameRef.current as (HTMLDivElement & { inert?: boolean }) | null;
    if (frame) frame.inert = !narrow && !directory;
  }, [narrow, directory]);
  useEffect(() => {
    if (!narrow) {
      setDrawerMounted(false);
      setDrawerShown(false);
      return;
    }
    if (drawerOpen && !zen) {
      setDrawerMounted(true);
      let id1 = 0;
      let id2 = 0;
      id1 = requestAnimationFrame(() => {
        id2 = requestAnimationFrame(() => setDrawerShown(true));
      });
      return () => {
        cancelAnimationFrame(id1);
        cancelAnimationFrame(id2);
      };
    }
    setDrawerShown(false);
    const tmr = window.setTimeout(() => setDrawerMounted(false), 220);
    return () => window.clearTimeout(tmr);
  }, [narrow, drawerOpen, zen]);
  const title = f ? draftName(f, pref.lang) : tr.home;
  useEffect(() => {
    document.title = f ? title + " · " + tr.appName : tr.appTitle;
    return () => {
      document.title = tr.appTitle;
    };
  }, [f, title, tr.appName, tr.appTitle]);
  useEffect(() => {
    const measure = () => {
      resize(innerWidth < 1100);
      if (innerWidth >= 1100) setDrawerOpen(false);
    };
    const outside = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) toggle(false);
      if (!formatRef.current?.contains(e.target as Node)) formatting(false);
    };
    window.addEventListener("resize", measure);
    window.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("pointerdown", outside);
    };
  }, []);
  useEffect(
    () =>
      useStudio.subscribe((s, prev) => {
        if (
          s.file &&
          prev.file &&
          s.file.project.id === prev.file.project.id &&
          s.file.chapters.length === prev.file.chapters.length - 1
        )
          recover(prev.file.chapters.find((c) => !s.file!.chapters.some((o) => o.id === c.id)));
      }),
    [],
  );
  useEffect(() => {
    if (undo) {
      const tmr = setTimeout(() => recover(undefined), 15000);
      return () => clearTimeout(tmr);
    }
  }, [undo]);
  useHotkey((e) => {
    const mod = e.ctrlKey || e.metaKey,
      k = e.key.toLowerCase();
    if (
      e.altKey &&
      (k === "arrowleft" || k === "arrowright") &&
      !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
    ) {
      e.preventDefault();
      navigate(k === "arrowleft" ? visits.back : visits.next);
    } else if (mod && k === "k") {
      syncCaret();
      formatting(false);
      e.preventDefault();
      toggle(false);
      setDrawerOpen(false);
      command(true);
    } else if (mod && k === "s") {
      e.preventDefault();
      if (f) void save(true);
    } else if (e.key === "F11" || (e.ctrlKey && e.metaKey && k === "f")) {
      e.preventDefault();
      fs.toggleFullscreen();
    } else if (mod && k === "f") {
      if (!f || !ch) return;
      e.preventDefault();
      setDrawerOpen(false);
      search("");
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".find input")?.select());
    } else if (mod && k === "o") {
      e.preventDefault();
      chooseFile();
    } else if (mod && k === "n") {
      e.preventDefault();
      if (e.shiftKey && f) create();
      else void newDraft();
    } else if (mod && k === "\\" && !zen) {
      e.preventDefault();
      flipLeft();
    } else if (k === "f8") {
      if (!f || !ch) return;
      e.preventDefault();
      switchFocus();
    } else if (k === "escape") {
      if (formats) formatting(false);
      else if (menu) toggle(false);
      else if (drawerOpen) setDrawerOpen(false);
      else if (find !== null) {
        search(null);
        ed?.commands.focus();
      } else if (zen) exitZen();
    } else if (
      e.altKey &&
      f &&
      ch &&
      !single &&
      ["arrowup", "arrowdown"].includes(k) &&
      !e.defaultPrevented
    ) {
      e.preventDefault();
      const next = f.chapters[f.chapters.indexOf(ch) + (k === "arrowup" ? -1 : 1)];
      if (next) go(next.id);
    }
  });
  const fileMenu = (value: DialogName) => {
    toggle(false);
    show(value);
  };
  const openFind = useCallback(() => {
    toggle(false);
    setDrawerOpen(false);
    search("");
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".find input")?.select());
  }, []);
  const showDetails = () => {
    toggle(false);
    focus(false);
    panel("chapters");
    if (narrow) setDrawerOpen(true);
    else setLeft(true);
  };
  const openPalette = () => {
    setDrawerOpen(false);
    command(true);
  };
  const showProgress = (button: HTMLButtonElement) => {
    const seconds = session ? Math.floor((Date.now() - Date.parse(session.start)) / 1000) : 0;
    button.title = tr.dailyProgressFullTip(
      format(displayed, pref.lang),
      format(pref.goal, pref.lang),
      Math.floor(seconds / 60),
      seconds % 60,
    );
  };
  const navigate = (idx: number) => {
    setDrawerOpen(false);
    search(null);
    panel("docs");
    visits.jump(idx);
  };
  const saved = {
    saved: tr.saveSaved,
    saving: tr.saveSaving,
    unsaved: tr.saveUnsaved,
    error: tr.saveError,
  }[saveState];
  const sidebarContent = (
    <div className={"navigation" + (narrow && drawerShown ? " drawerOpen" : "")}>
      {single || side === "docs" || !f ? (
        <Library
          lang={pref.lang}
          tab={libTab}
          setTab={setLibTab}
          standaloneLabelMode={pref.standaloneLabelMode}
          setStandaloneLabelMode={setStandaloneLabelMode}
          close={() => setDrawerOpen(false)}
          goHome={goHome}
          settings={settings}
          create={newDraft}
          createProject={() => fileMenu("newProject")}
          openDialog={fileMenu}
          add={create}
          searchAll={openPalette}
          details={showDetails}
          expanded={expanded}
          toggleFolder={toggleFolder}
          openFolder={openFolder}
          collapseAll={collapseAll}
        >
          {f && <ChapterList lang={pref.lang} embedded select={go} close={flipLeft} add={create} />}
        </Library>
      ) : (
        <>
          <div className="detailHead" data-tauri-drag-region>
            <Icon label={tr.backToDocs} onClick={browse}>
              <ChevronLeft />
            </Icon>
            <span className="detailTitle">{tr.outline}</span>
          </div>
          <ChapterList lang={pref.lang} select={go} close={flipLeft} add={create} />
        </>
      )}
    </div>
  );
  return (
    <div
      ref={deskRef}
      style={{ "--sideWidth": effectiveSideWidth + "px" } as CSSProperties}
      className={
        "desk shell" +
        (revealed ? " appEnter" : " appHidden") +
        (zen ? " zen" : "") +
        (typing ? " isTyping" : "") +
        (resizingSide ? " resizingSide" : "") +
        (macOverlay ? " macOverlay" : "") +
        (fs.fullscreen ? " isFullscreen" : "") +
        (!narrow && directory ? " sidebarOpen" : "")
      }
    >
      {narrow && drawerMounted && (
        <button
          aria-label={tr.closeOverlay}
          className={"scrim" + (drawerShown ? " drawerOpen" : "")}
          onClick={() => setDrawerOpen(false)}
        />
      )}
      {narrow ? (
        drawerMounted && sidebarContent
      ) : (
        <div
          ref={navFrameRef}
          className={"navFrame" + (!directory ? " collapsed" : "")}
          aria-hidden={!directory}
        >
          {sidebarContent}
        </div>
      )}
      <div className="writing">
        {!narrow && directory && (
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label={tr.resizeSidebar}
            aria-valuemin={200}
            aria-valuemax={440}
            aria-valuenow={effectiveSideWidth}
            title={tr.resizeSidebarTip}
            className={"sideResizer" + (resizingSide ? " active" : "")}
            onPointerDown={startResizeSide}
            onDoubleClick={() => setSavedSideWidth(256)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                setSavedSideWidth(clampSideWidth(effectiveSideWidth - 16));
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                setSavedSideWidth(clampSideWidth(effectiveSideWidth + 16));
              } else if (e.key === "Home") {
                e.preventDefault();
                setSavedSideWidth(256);
              }
            }}
          />
        )}
        <header className="bar" data-tauri-drag-region onPointerDownCapture={syncCaret}>
          {!zen && (
            <div className="row barLeft" data-tauri-drag-region>
              <Icon label={tr.sidebar} aria-pressed={directory} onClick={flipLeft}>
                <PanelLeft />
              </Icon>
              <Icon label={tr.back} disabled={visits.back < 0} onClick={() => navigate(visits.back)}>
                <ChevronLeft />
              </Icon>
              <Icon label={tr.forward} disabled={visits.next < 0} onClick={() => navigate(visits.next)}>
                <ChevronRight />
              </Icon>
              <div className="crumbs">
                {f ? (
                  <>
                    <button
                      className="titleButton"
                      title={single ? tr.docInfo : tr.projectInfo}
                      onClick={() => show("metadata")}
                    >
                      <b>{title}</b>
                    </button>
                    {!single && ch && (
                      <>
                        <span>/</span>
                        <button
                          className="chapterCrumb"
                          title={tr.selectChapterTitle}
                          onClick={() => document.querySelector<HTMLInputElement>(".chapterTitle")?.select()}
                        >
                          {chapterLabel(ch, pref.lang)}
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <span className="homeCrumb">{tr.home}</span>
                )}
              </div>
            </div>
          )}
          <div className="row barRight" data-tauri-drag-region>
            {!zen && f && ch && (
              <div className="menuWrap" ref={formatRef}>
                <button
                  className="formatToggle"
                  title={tr.textFormat}
                  aria-label={tr.textFormat}
                  aria-expanded={formats}
                  onClick={() => formatting(!formats)}
                >
                  Aa
                </button>
                {formats && ed && (
                  <div className="formatBar">
                    <Tools ed={ed} lang={pref.lang} />
                    <div className="quickTypo" onMouseDown={(e) => e.preventDefault()}>
                      <div className="quickRow">
                        <span className="quickLabel">{tr.fontShort}</span>
                        <div className="quickFonts">
                          {[2, 0, 1].map((idx) => (
                            <button
                              key={idx}
                              type="button"
                              className={pref.font === idx ? "active" : ""}
                              onClick={() => setPref({ ...pref, font: idx })}
                            >
                              {quickFontLabels[pref.lang][idx]}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="quickRow">
                        <span className="quickLabel">{tr.sizeShort}</span>
                        <div className="quickStepper">
                          <Icon
                            label={tr.decrease(tr.fontSize)}
                            disabled={pref.size <= 14}
                            onClick={() => setPref({ ...pref, size: Math.max(14, pref.size - 1) })}
                          >
                            <Minus />
                          </Icon>
                          <span>{pref.size}</span>
                          <Icon
                            label={tr.increase(tr.fontSize)}
                            disabled={pref.size >= 30}
                            onClick={() => setPref({ ...pref, size: Math.min(30, pref.size + 1) })}
                          >
                            <Plus />
                          </Icon>
                        </div>
                        <button
                          type="button"
                          className="quickMore"
                          onClick={() => {
                            formatting(false);
                            settings();
                          }}
                        >
                          {tr.moreTypography}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
            {!zen && (
              <div ref={menuRef} className="menuWrap">
                <Icon label={tr.moreActions} aria-expanded={menu} onClick={() => toggle(!menu)}>
                  <Ellipsis />
                </Icon>
                {menu && (
                  <div className="menu">
                    {f && (
                      <>
                        <button onClick={() => fileMenu("metadata")}>
                          <NotebookPen />
                          {single ? tr.docInfo : tr.projectInfo}
                        </button>
                        <button onClick={toggleLabelMode}>
                          {timeMode ? <Hash /> : <Clock3 />}
                          {timeMode ? tr.useIndexHeader : tr.useTimeHeader}
                        </button>
                      </>
                    )}
                    <button onClick={newDraft}>
                      <SquarePen />
                      {tr.newDoc}
                    </button>
                    <button onClick={() => fileMenu("newProject")}>
                      <FolderPlus />
                      {tr.newProject}
                    </button>
                    {f && (
                      <>
                        <button onClick={create}>
                          <Plus />
                          {tr.newChapter}
                        </button>
                        {ch && (
                          <button onClick={divide} title={tr.splitAtCursorTip}>
                            <Scissors />
                            {tr.splitAtCursor}
                          </button>
                        )}
                      </>
                    )}
                    <button
                      onClick={() => {
                        toggle(false);
                        chooseFile();
                      }}
                    >
                      <FileUp />
                      {tr.importDoc}
                    </button>
                    {f && (
                      <>
                        {ch && (
                          <button onClick={openFind}>
                            <Search />
                            {tr.findAndReplace}
                          </button>
                        )}
                        {!single && (
                          <button onClick={showDetails}>
                            <BookOpen />
                            {tr.browseChapters}
                          </button>
                        )}
                        <button onClick={() => fileMenu("history")}>
                          <History />
                          {tr.versionHistory}
                        </button>
                        <button onClick={() => fileMenu("export")}>
                          <Download />
                          {tr.exportDoc}
                        </button>
                      </>
                    )}
                    <hr />
                    <button
                      onClick={() => {
                        toggle(false);
                        fs.toggleFullscreen();
                      }}
                    >
                      {fs.fullscreen ? <Minimize2 /> : <Maximize2 />}
                      {fs.fullscreen ? tr.exitFullscreen : tr.enterFullscreen}
                    </button>
                    <button
                      onClick={() => {
                        toggle(false);
                        settings();
                      }}
                    >
                      <Settings2 />
                      {tr.preferences}
                    </button>
                    <button onClick={toggleLanguage}>
                      <Globe />
                      {tr.switchLanguage}
                    </button>
                    <button
                      onClick={() => {
                        toggle(false);
                        command(true);
                      }}
                    >
                      <SquareTerminal />
                      {tr.commandPalette}
                    </button>
                    <button onClick={() => fileMenu("keys")}>
                      <Keyboard />
                      {tr.shortcuts}
                    </button>
                  </div>
                )}
              </div>
            )}
            {f && ch && (
              <Icon label={zen ? tr.exitFocus : tr.enterFocus} onClick={switchFocus}>
                {zen ? <Minimize /> : <Maximize />}
              </Icon>
            )}
          </div>
          {custom && <WindowControls lang={pref.lang} fullscreen={fs.fullscreen} />}
        </header>
        <div className="workspace">
          <main className="canvas">
            {f && ch ? (
              <Editor
                c={ch}
                p={pref}
                ready={ready}
                search={find}
                close={() => search(null)}
                onTyping={onTyping}
                onJumpChapter={(id) => go(id)}
                onFind={openFind}
                onSplit={divide}
                standaloneIndex={standaloneIdx}
                onSetStandaloneLabelMode={setStandaloneLabelMode}
              />
            ) : f && book ? (
              <div className="homeCanvas">
                <div className="homeInner emptyProject">
                  <div className="homeHead">
                    <div className="homeMark">
                      <Folder />
                    </div>
                    <div className="homeIntro">
                      <h1>{title}</h1>
                      <p>{book.description.trim() || tr.emptyProjectHint}</p>
                    </div>
                  </div>
                  <div className="homeActions projectActions">
                    <button type="button" className="homeAction primaryAction" onClick={create}>
                      <Plus />
                      <span>
                        <b>{tr.newPage}</b>
                        <small>{tr.projectNewEntryHint}</small>
                      </span>
                      <kbd>{`${modKey} ${shiftKey} N`}</kbd>
                    </button>
                    <button type="button" className="homeAction" onClick={() => fileMenu("metadata")}>
                      <NotebookPen />
                      <span>
                        <b>{tr.projectInfo}</b>
                        <small>{tr.projectInfoHint}</small>
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <Home
                lang={pref.lang}
                standaloneLabelMode={pref.standaloneLabelMode}
                onNewDoc={() => void newDraft()}
                onNewProject={() => fileMenu("newProject")}
                onImport={chooseFile}
                onOpen={(id) => void useStudio.getState().open(id)}
                onOpenTrash={openTrashInSidebar}
              />
            )}
          </main>
        </div>
        <footer className="status">
          {f && book ? (
            <button
              className={saveState === "error" ? "problem" : ""}
              title={path + ` · ${modKey} S`}
              onClick={() => void save(true)}
            >
              {saveState === "saved" ? (
                <Check />
              ) : saveState === "error" ? (
                <CircleAlert />
              ) : (
                <Loader2 className="spin" />
              )}
              {!library.projects.some((b) => b.id === book.id) && saveState === "saved"
                ? tr.localDraft
                : saved}
            </button>
          ) : (
            <span>{tr.homeStats(liveDocs.length, format(libraryTotal, pref.lang))}</span>
          )}

          <span className="grow" />
          {!zen && f && ed && <CursorLocation ed={ed} lang={pref.lang} showPos={pref.numbered} />}
          {f && ch && !single && (
            <span>{tr.chapterChars(format(getChapterStats(ch).totalChars, pref.lang))}</span>
          )}
          {f && ch && !single && <span className="statusSeparator">·</span>}
          {f && <span>{tr.totalChars(format(total, pref.lang))}</span>}
          {!zen && (
            <button
              className="daily"
              onMouseEnter={(e) => showProgress(e.currentTarget)}
              onFocus={(e) => showProgress(e.currentTarget)}
              onClick={settings}
              aria-label={tr.dailyProgressAria(
                format(displayed, pref.lang),
                format(pref.goal, pref.lang),
              )}
              title={tr.dailyProgressTip(format(displayed, pref.lang), format(pref.goal, pref.lang))}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="10" cy="10" r="8" stroke="var(--stroke)" />
                <circle
                  cx="10"
                  cy="10"
                  r="8"
                  pathLength="100"
                  strokeDasharray={Math.min(100, (displayed / pref.goal) * 100) + " 100"}
                  stroke="var(--accent)"
                />
              </svg>
            </button>
          )}
        </footer>
      </div>
      {undo && (
        <div className="toast">
          <span>{tr.deletedChapterPrefix}</span>
          <span className="nameChip">{chapterLabel(undo, pref.lang).slice(0, 16)}</span>
          <button
            onClick={() => {
              restoreChapter(undo);
              recover(undefined);
            }}
          >
            {tr.undo}
          </button>
        </div>
      )}
      {palette && (
        <CommandPalette
          lang={pref.lang}
          close={() => command(false)}
          jump={(id) => {
            go(id);
            if (ch && id === ch.id) ed?.commands.focus();
          }}
          commands={[
            { label: tr.newDoc, keys: `${modKey} N`, icon: <SquarePen />, run: newDraft },
            {
              label: tr.newProject,
              keywords: "project folder 新建 项目 文件夹",
              icon: <FolderPlus />,
              run: () => fileMenu("newProject"),
            },
            ...(f
              ? [
                  {
                    label: tr.newChapter,
                    keys: `${modKey} ${shiftKey} N`,
                    icon: <Plus />,
                    run: create,
                  },
                  ...(ch ? [{ label: tr.splitAtCursor, icon: <Scissors />, run: divide }] : []),
                ]
              : []),
            { label: tr.importDoc, keys: `${modKey} O`, icon: <FileUp />, run: chooseFile },
            ...(f
              ? [
                  ...(ch
                    ? [
                        {
                          label: tr.findAndReplace,
                          keys: `${modKey} F`,
                          icon: <Search />,
                          run: openFind,
                        },
                        {
                          label: zen ? tr.exitFocusCmd : tr.focusModeCmd,
                          keys: "F8",
                          icon: zen ? <Minimize /> : <Maximize />,
                          run: switchFocus,
                        },
                      ]
                    : []),
                  {
                    label: tr.saveLocalCmd,
                    keys: `${modKey} S`,
                    icon: <Save />,
                    run: () => void save(true),
                  },
                  { label: tr.versionHistory, icon: <History />, run: () => fileMenu("history") },
                  { label: tr.exportDoc, icon: <Download />, run: () => fileMenu("export") },
                ]
              : []),
            {
              label: fs.fullscreen ? tr.exitFullscreen : tr.enterFullscreen,
              keys: fullscreenKey,
              keywords: "fullscreen 全屏 彻底全屏",
              icon: fs.fullscreen ? <Minimize2 /> : <Maximize2 />,
              run: fs.toggleFullscreen,
            },
            { label: tr.preferences, icon: <Settings2 />, run: settings },
            {
              label: tr.switchLanguage,
              keywords: "language english chinese zh en 语言 中文 英文",
              icon: <Globe />,
              run: toggleLanguage,
            },
            ...(f && !single ? [{ label: tr.browseChapters, icon: <BookOpen />, run: showDetails }] : []),
            ...(f
              ? [
                  {
                    label: single ? tr.docInfo : tr.projectInfo,
                    icon: <NotebookPen />,
                    run: () => fileMenu("metadata"),
                  },
                ]
              : []),
            ...(f
              ? [
                  {
                    label: timeMode ? tr.useIndexHeader : tr.useTimeHeader,
                    keywords: "time date timestamp index header 时间 日期 序号 标注",
                    icon: timeMode ? <Hash /> : <Clock3 />,
                    run: toggleLabelMode,
                  },
                ]
              : []),
            {
              label: tr.browseDocsCmd,
              icon: <PanelLeft />,
              run: () => {
                focus(false);
                browse();
              },
            },
            ...library.projects
              .filter((b) => !b.deletedAt && b.id !== bookId)
              .map((b) => ({
                label: b.name,
                keys: tr.docBadge,
                run: () => void useStudio.getState().open(b.id),
              })),
          ]}
        />
      )}
      {dialog && (
        <Dialogs
          name={dialog}
          lang={pref.lang}
          standaloneLabelMode={pref.standaloneLabelMode}
          onSetStandaloneLabelMode={setStandaloneLabelMode}
          close={() => show(undefined)}
        />
      )}
    </div>
  );
}

export default function App() {
  useLifecycle();
  const custom = useCustomFrame();
  const macOverlay = useMacOverlay();
  const fs = useFullscreen();
  const visits = useVisits();
  const { file, ready, load, error, notice, busy } = useStudio();
  const [raw, set] = usePref("preferences", defaults);
  const pref = resolvePref(raw);
  const tr = t(pref.lang);
  const [settings, show] = useState(false);
  const open = useCallback(() => show(true), []);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [revealed, setRevealed] = useState(() => !isTauri());
  const autoExpandedFor = useRef<string>("");
  const shownRef = useRef(false);

  const currentProjectId = file?.project.id ?? "";
  const currentIsMulti = !!file && (file.project.kind === "novel" || file.chapters.length > 1);
  useEffect(() => {
    if (!currentProjectId || !currentIsMulti) return;
    const key = currentProjectId + ":" + (file?.chapters.length ?? 0);
    if (autoExpandedFor.current !== key) {
      autoExpandedFor.current = key;
      setExpanded((prev) => {
        if (prev.has(currentProjectId)) return prev;
        const next = new Set(prev);
        next.add(currentProjectId);
        return next;
      });
    }
  }, [currentProjectId, currentIsMulti, file?.chapters.length]);

  const toggleFolder = useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const openFolder = useCallback((id: string) => {
    setExpanded((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);
  const collapseAll = useCallback(() => setExpanded(new Set()), []);

  useLayoutEffect(() => {
    setActiveLang(pref.lang);
    const root = document.documentElement;
    root.lang = pref.lang === "en" ? "en" : "zh-CN";
    const media = matchMedia("(prefers-color-scheme:dark)");
    const refresh = () => {
      const theme =
        pref.theme === "system"
          ? media.matches
            ? "dark"
            : "light"
          : pref.theme === "warm"
            ? "warm"
            : pref.theme === "dark"
              ? "dark"
              : "light";
      const changed = root.dataset.theme && root.dataset.theme !== theme;
      if (changed) root.classList.add("themeSwitching");
      root.dataset.theme = theme;
      root.style.backgroundColor =
        theme === "dark" ? "#1a1b1d" : theme === "warm" ? "#f8f5ee" : "#fcfcfb";
      if (changed) {
        void root.offsetHeight;
        root.classList.remove("themeSwitching");
      }
      if (isTauri())
        void getCurrentWindow()
          .setTheme(theme === "dark" ? "dark" : "light")
          .catch(() => {
            /* Keep the system title bar on unsupported platforms. */
          });
    };
    refresh();
    media.addEventListener("change", refresh);
    return () => media.removeEventListener("change", refresh);
  }, [pref.theme, pref.lang]);

  // Reveal the hidden Tauri window only after the initial theme, fonts, and document are ready (zero flash).
  // On macOS WKWebView, requestAnimationFrame can be suspended while the window is hidden (visible: false),
  // so every reveal path is paired with a short setTimeout fallback (and a Rust-side failsafe in lib.rs).
  useEffect(() => {
    if (!isTauri() || shownRef.current) return;
    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;
    let timer = 0;
    const reveal = () => {
      if (cancelled || shownRef.current) return;
      shownRef.current = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(timer);
      const win = getCurrentWindow();
      const dark = document.documentElement.dataset.theme === "dark";
      void win
        .setTheme(dark ? "dark" : "light")
        .catch(() => {})
        .then(() => win.show())
        .then(() => win.unminimize().catch(() => {}))
        .then(() => {
          setRevealed(true);
          return win.setFocus();
        })
        .catch(() => setRevealed(true));
    };
    if (ready) {
      timer = window.setTimeout(reveal, 160);
      const fontsReady = document.fonts
        ? Promise.race([document.fonts.ready, new Promise((r) => window.setTimeout(r, 120))])
        : Promise.resolve();
      void fontsReady.then(() => {
        if (cancelled || shownRef.current) return;
        window.clearTimeout(timer);
        timer = window.setTimeout(reveal, 40);
        raf1 = requestAnimationFrame(() => {
          raf2 = requestAnimationFrame(reveal);
        });
      });
      return () => {
        cancelled = true;
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
        window.clearTimeout(timer);
      };
    }
    timer = window.setTimeout(reveal, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [ready]);

  useEffect(() => {
    if (notice) {
      const tmr = setTimeout(() => useStudio.getState().notify(""), 3200);
      return () => clearTimeout(tmr);
    }
  }, [notice]);

  return (
    <>
      <div className="app" aria-busy={busy}>
        {custom && !ready && (
          <div className="loadingBar" data-tauri-drag-region>
            <WindowControls lang={pref.lang} />
          </div>
        )}
        {!ready ? (
          error ? (
            <div className="empty">
              <p>{error}</p>
              <button className="primary" onClick={() => void load(true)}>
                {tr.retryLoad}
              </button>
            </div>
          ) : (
            <div className="bootSplash" aria-label={tr.loading}>
              <div className="bootMark">
                <img src="/studio.svg" alt="" />
              </div>
              <span className="bootName">{tr.appName}</span>
            </div>
          )
        ) : (
          <Desk
            custom={custom}
            macOverlay={macOverlay}
            fs={fs}
            revealed={revealed}
            visits={visits}
            pref={pref}
            setPref={set}
            settings={open}
            expanded={expanded}
            toggleFolder={toggleFolder}
            openFolder={openFolder}
            collapseAll={collapseAll}
          />
        )}
      </div>
      <ImportFile lang={pref.lang} />
      <ContextMenuHost lang={pref.lang} />
      {settings && <Settings p={pref} set={set} close={() => show(false)} />}
      {error && ready && (
        <div className="toast problem" role="alert">
          {error}
          <Icon label={tr.dismissNotice} onClick={() => useStudio.setState({ error: "" })}>
            <X />
          </Icon>
        </div>
      )}
      {notice && !error && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </>
  );
}
