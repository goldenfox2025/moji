import { useState, useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import { Extension } from "@tiptap/core";
import {
  EditorContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type Editor as Tip,
  type NodeViewProps,
} from "@tiptap/react";
import Placeholder from "@tiptap/extension-placeholder";
import StarterKit from "@tiptap/starter-kit";
import { EditorState, Plugin, PluginKey, Selection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import {
  ArrowDown,
  ArrowUp,
  Bold,
  BookOpen,
  ClipboardPaste,
  Clock3,
  Copy,
  Hash,
  Heading2,
  Italic,
  List,
  Quote,
  Redo2,
  Scissors,
  Search,
  TextSelect,
  Undo2,
  X,
} from "lucide-react";
import { Icon, fonts, type Pref } from "./Common";
import { openContextMenu, openInputContextMenu, writeClipboardText } from "./ContextMenu";
import { createAutoPairPlugin, insertPairedText } from "../utils/editorPairs";
import { ReferenceNode } from "../utils/referenceNode";
import { chapterBadge, chapterLabel, formatTimestampLabel } from "../utils/manuscript";
import { getLang, modKey, t, type Lang } from "../utils/i18n";
import { useStudio } from "../store";
import type { Chapter, LabelMode } from "../types";

const mark = new PluginKey<DecorationSet>("found");

type SlashTrigger = { from: number; to: number; query: string };
type SlashChapter = { id: string; num: string; label: string };

function detectSlashTrigger(ed: Tip): SlashTrigger | null {
  if (ed.isDestroyed || !ed.isFocused || ed.view.composing) return null;
  const { selection } = ed.state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if (!$from.parent.isTextblock) return null;
  const textBefore = $from.parent.textBetween(0, $from.parentOffset, "", "\uFFFC");
  const slashIdx = textBefore.lastIndexOf("/");
  if (slashIdx < 0) return null;
  if (slashIdx > 0 && /[A-Za-z0-9:/]/.test(textBefore[slashIdx - 1])) return null;
  const query = textBefore.slice(slashIdx + 1);
  if (query.length > 24 || /[\s/\uFFFC]/.test(query)) return null;
  return { from: $from.pos - query.length - 1, to: $from.pos, query };
}

function createWriterExtension(
  isAutoPairEnabled: () => boolean,
  onSlashKey: (e: KeyboardEvent) => boolean,
) {
  return Extension.create({
    name: "writer",
    addProseMirrorPlugins() {
      return [
        new Plugin({
          props: {
            handleKeyDown(_view, event) {
              return onSlashKey(event);
            },
          },
        }),
        createAutoPairPlugin(isAutoPairEnabled),
        new Plugin({
          props: {
            decorations({ selection, doc }) {
              const pos = selection.$head;
              if (!pos.depth) return null;
              return DecorationSet.create(doc, [
                Decoration.node(pos.before(1), pos.after(1), { class: "activeBlock" }),
              ]);
            },
          },
        }),
        new Plugin({
          key: mark,
          state: {
            init: () => DecorationSet.empty,
            apply: (tr, prev) => tr.getMeta(mark) ?? (tr.docChanged ? DecorationSet.empty : prev),
          },
          props: { decorations: (state) => mark.getState(state) },
        }),
      ];
    },
    addKeyboardShortcuts() {
      return {
        "Mod-Home": () => {
          const { state, dispatch } = this.editor.view;
          dispatch(state.tr.setSelection(Selection.atStart(state.doc)).scrollIntoView());
          return true;
        },
        "Mod-End": () => {
          const { state, dispatch } = this.editor.view;
          dispatch(state.tr.setSelection(Selection.atEnd(state.doc)).scrollIntoView());
          return true;
        },
        Tab: () =>
          this.editor.isActive("listItem")
            ? this.editor.commands.sinkListItem("listItem")
            : false,
        "Shift-Tab": () =>
          this.editor.isActive("listItem")
            ? this.editor.commands.liftListItem("listItem")
            : false,
        "Mod-Alt-q": () => insertPairedText(this.editor.view, "「", "」"),
        "Mod-Alt-8": () => insertPairedText(this.editor.view, "（", "）"),
        "Mod-Alt-[": () => insertPairedText(this.editor.view, "【", "】"),
        "Mod-Alt--": () => this.editor.chain().focus().insertContent("——").run(),
      };
    },
  });
}

function createInteractiveReferenceNode(onJumpChapter: (chapterId: string) => void) {
  function ReferenceChip({ node, selected }: NodeViewProps) {
    const tr = t(getLang());
    const targetId = String(node.attrs.targetId || "");
    const storedLabel = String(node.attrs.label || "");
    const file = useStudio((s) => s.file);

    const resolved = useMemo(() => {
      if (!file) return null;
      const idx = file.chapters.findIndex((ch) => ch.id === targetId);
      if (idx < 0) return null;
      const hit = file.chapters[idx];
      const lang = getLang();
      const title = chapterLabel(hit, lang);
      const badge = chapterBadge(hit, idx, file.project.labelMode === "time");
      return {
        label: hit.title.trim() || storedLabel || title,
        tip: tr.refChapterTip(badge, title),
      };
    }, [file, targetId, storedLabel, tr]);

    return (
      <NodeViewWrapper
        as="span"
        className={"inlineRef" + (selected ? " isSelected" : "") + (!resolved ? " isMissing" : "")}
        data-ref-id={targetId}
        contentEditable={false}
        title={resolved?.tip ?? storedLabel}
        onMouseDown={(e: React.MouseEvent) => e.preventDefault()}
        onClick={(e: React.MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
          if (resolved) onJumpChapter(targetId);
        }}
      >
        <span className="inlineRefMark" aria-hidden="true">
          §
        </span>
        {resolved?.label ?? (storedLabel || tr.refRemoved)}
      </NodeViewWrapper>
    );
  }

  return ReferenceNode.extend({
    addNodeView() {
      return ReactNodeViewRenderer(ReferenceChip);
    },
  });
}

export function CursorLocation({ ed, lang, showPos }: { ed: Tip; lang: Lang; showPos: boolean }) {
  const [label, setLabel] = useState("");
  useEffect(() => {
    const tr = t(lang);
    function refresh() {
      if (ed.isDestroyed) return;
      const { selection, doc } = ed.state;
      const { $head, from, to } = selection;
      if (!selection.empty) {
        setLabel(tr.selectedChars(Array.from(doc.textBetween(from, to, "")).length));
        return;
      }
      if (!showPos || !$head.depth) {
        setLabel("");
        return;
      }
      const col = Array.from($head.parent.textBetween(0, $head.parentOffset, "", " ")).length + 1;
      setLabel(tr.cursorPos($head.index(0) + 1, col));
    }
    refresh();
    ed.on("selectionUpdate", refresh);
    ed.on("update", refresh);
    return () => {
      ed.off("selectionUpdate", refresh);
      ed.off("update", refresh);
    };
  }, [ed, lang, showPos]);
  if (!label) return null;
  return <span className="cursorLocation">{label}</span>;
}

export function Tools({ ed, lang }: { ed: Tip; lang: Lang }) {
  const tr = t(lang);
  const [, refresh] = useState(0);
  useEffect(() => {
    const f = () => refresh((n) => n + 1);
    ed.on("transaction", f);
    return () => {
      ed.off("transaction", f);
    };
  }, [ed]);
  if (ed.isDestroyed) return null;
  return (
    <div className="tools row" onMouseDown={(e) => e.preventDefault()}>
      <Icon label={tr.undoBtn} disabled={!ed.can().undo()} onClick={() => ed.chain().focus().undo().run()}>
        <Undo2 />
      </Icon>
      <Icon label={tr.redoBtn} disabled={!ed.can().redo()} onClick={() => ed.chain().focus().redo().run()}>
        <Redo2 />
      </Icon>
      <i />
      <Icon
        label={tr.boldBtn}
        aria-pressed={ed.isActive("bold")}
        onClick={() => ed.chain().focus().toggleBold().run()}
      >
        <Bold />
      </Icon>
      <Icon
        label={tr.italicBtn}
        aria-pressed={ed.isActive("italic")}
        onClick={() => ed.chain().focus().toggleItalic().run()}
      >
        <Italic />
      </Icon>
      <Icon
        label={tr.heading2}
        aria-pressed={ed.isActive("heading", { level: 2 })}
        onClick={() => ed.chain().focus().toggleHeading({ level: 2 }).run()}
      >
        <Heading2 />
      </Icon>
      <Icon
        label={tr.quote}
        aria-pressed={ed.isActive("blockquote")}
        onClick={() => ed.chain().focus().toggleBlockquote().run()}
      >
        <Quote />
      </Icon>
      <Icon
        label={tr.bulletList}
        aria-pressed={ed.isActive("bulletList")}
        onClick={() => ed.chain().focus().toggleBulletList().run()}
      >
        <List />
      </Icon>
    </div>
  );
}

function SelectionBubble({
  ed,
  lang,
  scrollRef,
}: {
  ed: Tip;
  lang: Lang;
  scrollRef: React.RefObject<HTMLDivElement>;
}) {
  const tr = t(lang);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    const update = () => {
      if (ed.isDestroyed || !ed.isFocused || ed.view.composing) {
        setPos(null);
        return;
      }
      const { selection } = ed.state;
      if (selection.empty) {
        setPos(null);
        return;
      }
      const box = scrollRef.current;
      if (!box) return;
      try {
        const start = ed.view.coordsAtPos(selection.from);
        const end = ed.view.coordsAtPos(selection.to);
        const rect = box.getBoundingClientRect();
        const relTop = Math.min(start.top, end.top) - rect.top;
        if (relTop < 28 || relTop > rect.height) {
          setPos(null);
          return;
        }
        const midX = (start.left + end.right) / 2 - rect.left;
        const topY = relTop + box.scrollTop - 44;
        setPos({
          top: Math.max(8, topY),
          left: Math.max(12, Math.min(rect.width - 156, midX - 66)),
        });
      } catch {
        setPos(null);
      }
    };
    const hide = () => setPos(null);
    const box = scrollRef.current;
    ed.on("selectionUpdate", update);
    ed.on("blur", hide);
    box?.addEventListener("scroll", hide, { passive: true });
    box?.addEventListener("contextmenu", hide);
    return () => {
      ed.off("selectionUpdate", update);
      ed.off("blur", hide);
      box?.removeEventListener("scroll", hide);
      box?.removeEventListener("contextmenu", hide);
    };
  }, [ed, scrollRef]);

  if (!pos || ed.isDestroyed) return null;
  return (
    <div
      className="selectionBubble"
      style={{ top: pos.top, left: pos.left }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <Icon
        label={tr.boldShort}
        aria-pressed={ed.isActive("bold")}
        onClick={() => ed.chain().focus().toggleBold().run()}
      >
        <Bold />
      </Icon>
      <Icon
        label={tr.italicShort}
        aria-pressed={ed.isActive("italic")}
        onClick={() => ed.chain().focus().toggleItalic().run()}
      >
        <Italic />
      </Icon>
      <Icon
        label={tr.heading2}
        aria-pressed={ed.isActive("heading", { level: 2 })}
        onClick={() => ed.chain().focus().toggleHeading({ level: 2 }).run()}
      >
        <Heading2 />
      </Icon>
      <Icon
        label={tr.quote}
        aria-pressed={ed.isActive("blockquote")}
        onClick={() => ed.chain().focus().toggleBlockquote().run()}
      >
        <Quote />
      </Icon>
    </div>
  );
}

function Find({
  ed,
  lang,
  first,
  close,
}: {
  ed: Tip;
  lang: Lang;
  first: string;
  close: () => void;
}) {
  const tr = t(lang);
  const [q, query] = useState(first),
    [to, setTo] = useState(""),
    [selected, pick] = useState(0);
  const [doc, setDoc] = useState(ed.state.doc);
  useEffect(() => {
    const update = () => setDoc(ed.state.doc);
    update();
    ed.on("update", update);
    ed.on("transaction", update);
    return () => {
      ed.off("update", update);
      ed.off("transaction", update);
      if (!ed.isDestroyed) ed.view.dispatch(ed.state.tr.setMeta(mark, DecorationSet.empty));
    };
  }, [ed]);
  const hits = useMemo(() => {
    const result: { from: number; to: number }[] = [];
    if (q)
      doc.descendants((node, pos) => {
        if (!node.isTextblock) return;
        const str = node.textBetween(0, node.content.size, "", "\uFFFC");
        const re = new RegExp(q.replace(/[.*+?^$()|[\]\\{}]/g, "\\$&"), "giu");
        for (const m of str.matchAll(re)) {
          const from = pos + 1 + m.index!;
          result.push({ from, to: from + m[0].length });
        }
        return false;
      });
    return result;
  }, [doc, q]);
  const i = hits.length ? selected % hits.length : 0;
  const step = (n: number) => pick((i + n + hits.length) % Math.max(hits.length, 1));
  useEffect(() => {
    if (ed.isDestroyed || ed.state.doc !== doc) return;
    const decorations = DecorationSet.create(
      doc,
      hits.map((r, n) => Decoration.inline(r.from, r.to, { class: n === i ? "match hit" : "match" })),
    );
    ed.view.dispatch(ed.state.tr.setMeta(mark, decorations));
    ed.view.dom.querySelector(".hit")?.scrollIntoView({ block: "center" });
  }, [ed, doc, hits, i]);
  function replace(all: boolean) {
    if (!hits.length || ed.state.doc !== doc) return;
    const trState = ed.state.tr;
    for (const r of all ? [...hits].reverse() : [hits[i]]) trState.insertText(to, r.from, r.to);
    ed.view.dispatch(trState);
    pick(all ? 0 : i);
  }
  return (
    <div
      className="find row"
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          step(e.shiftKey ? -1 : 1);
        }
      }}
    >
      <input
        autoFocus
        placeholder={tr.findPlaceholder}
        aria-label={tr.findPlaceholder}
        value={q}
        onChange={(e) => {
          query(e.target.value);
          pick(0);
        }}
      />
      <small>
        {hits.length ? i + 1 : 0}/{hits.length}
      </small>
      <Icon label={tr.prevMatch} disabled={!hits.length} onClick={() => step(-1)}>
        <ArrowUp />
      </Icon>
      <Icon label={tr.nextMatch} disabled={!hits.length} onClick={() => step(1)}>
        <ArrowDown />
      </Icon>
      <input
        placeholder={tr.replacePlaceholder}
        aria-label={tr.replacePlaceholder}
        value={to}
        onChange={(e) => setTo(e.target.value)}
      />
      <button disabled={!hits.length} onClick={() => replace(false)}>
        {tr.replaceOne}
      </button>
      <button disabled={!hits.length} onClick={() => replace(true)}>
        {tr.replaceAll}
      </button>
      <Icon label={tr.closeFind} onClick={close}>
        <X />
      </Icon>
    </div>
  );
}

export function Editor({
  c,
  p,
  ready,
  search,
  close,
  onTyping,
  onJumpChapter,
  onFind,
  onSplit,
  standaloneIndex,
  onSetStandaloneLabelMode,
}: {
  c: Chapter;
  p: Pref;
  ready: (e: Tip | null) => void;
  search: string | null;
  close: () => void;
  onTyping?: () => void;
  onJumpChapter: (chapterId: string) => void;
  onFind?: () => void;
  onSplit?: () => void;
  standaloneIndex?: number;
  onSetStandaloneLabelMode?: (mode: LabelMode) => void;
}) {
  const tr = t(p.lang);
  const { file, edit, change, position, scroll } = useStudio();
  const single = file!.project.kind === "essay";
  const timeMode = single ? p.standaloneLabelMode === "time" : file!.project.labelMode === "time";
  const title = single ? file!.project.name : c.title;
  const docKey = file!.project.id + ":" + c.id;
  const scrollRef = useRef<HTMLDivElement>(null);

  // Live refs keep the single persistent Tiptap instance synced across project/chapter switches
  // with zero unmount/remount flicker.
  const chapterIdRef = useRef(c.id);
  chapterIdRef.current = c.id;
  const changeRef = useRef(change);
  changeRef.current = change;
  const positionRef = useRef(position);
  positionRef.current = position;
  const scrollPosRef = useRef(scroll);
  scrollPosRef.current = scroll;
  const restoringRef = useRef(false);
  const applyingScrollRef = useRef(false);
  const searchRef = useRef(search);
  searchRef.current = search;
  const placeholderRef = useRef(tr.editorPlaceholder);
  placeholderRef.current = tr.editorPlaceholder;
  const autoPairRef = useRef(p.autoPair);
  autoPairRef.current = p.autoPair;
  const typewriterRef = useRef(p.typewriter);
  typewriterRef.current = p.typewriter;
  const typingRef = useRef(onTyping);
  typingRef.current = onTyping;
  const jumpRef = useRef(onJumpChapter);
  jumpRef.current = onJumpChapter;

  const [slash, setSlash] = useState<SlashTrigger | null>(null);
  const [slashPos, setSlashPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [slashIndex, setSlashIndex] = useState(0);
  const dismissedAtRef = useRef<number | null>(null);
  const syncedRef = useRef<{ ed: Tip | null; key: string | null }>({ ed: null, key: null });
  const initialContent = useRef(JSON.parse(c.content));

  const slashItems = useMemo<SlashChapter[]>(() => {
    if (!slash || !file || file.chapters.length <= 1) return [];
    const q = slash.query.trim().toLowerCase();
    return file.chapters
      .map((ch, i) => ({
        id: ch.id,
        num: chapterBadge(ch, i, timeMode),
        idx: String(i + 1),
        label: chapterLabel(ch, p.lang),
      }))
      .filter((item) => {
        if (item.id === c.id) return false;
        if (!q) return true;
        return item.num.includes(q) || item.idx === q || item.label.toLowerCase().includes(q);
      });
  }, [slash, file, c.id, timeMode, p.lang]);

  const slashStateRef = useRef({
    slash,
    items: slashItems,
    index: slashIndex,
    pick: (_item: SlashChapter) => {},
  });

  const writerExt = useMemo(
    () =>
      createWriterExtension(
        () => autoPairRef.current,
        (event) => {
          const cur = slashStateRef.current;
          if (!cur.slash || !cur.items.length || event.isComposing || event.keyCode === 229) return false;
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            dismissedAtRef.current = cur.slash.from;
            setSlash(null);
            return true;
          }
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setSlashIndex((i) => (i + 1) % cur.items.length);
            return true;
          }
          if (event.key === "ArrowUp") {
            event.preventDefault();
            setSlashIndex((i) => (i - 1 + cur.items.length) % cur.items.length);
            return true;
          }
          if (event.key === "Enter" || event.key === "Tab") {
            event.preventDefault();
            const chosen = cur.items[cur.index % cur.items.length];
            if (chosen) cur.pick(chosen);
            return true;
          }
          return false;
        },
      ),
    [],
  );

  const refExt = useMemo(() => createInteractiveReferenceNode((id) => jumpRef.current(id)), []);

  const centerCursor = (editor: Tip) => {
    if (!typewriterRef.current || editor.isDestroyed || !editor.isFocused) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    try {
      const coords = editor.view.coordsAtPos(editor.state.selection.head);
      const rect = scroller.getBoundingClientRect();
      const targetY = rect.top + rect.height * 0.44;
      const delta = coords.top - targetY;
      if (Math.abs(delta) > 28) {
        scroller.scrollTo({ top: Math.max(0, scroller.scrollTop + delta), behavior: "smooth" });
      }
    } catch {
      /* Ignore transient coordinate errors */
    }
  };

  const refreshSlash = (editor: Tip) => {
    const liveFile = useStudio.getState().file;
    if (!liveFile || liveFile.chapters.length <= 1) {
      setSlash(null);
      return;
    }
    const next = detectSlashTrigger(editor);
    if (!next) {
      dismissedAtRef.current = null;
      setSlash(null);
      return;
    }
    if (dismissedAtRef.current === next.from) {
      setSlash(null);
      return;
    }
    setSlash((prev) => {
      if (!prev || prev.query !== next.query || prev.from !== next.from) setSlashIndex(0);
      return next;
    });
    const box = scrollRef.current;
    if (box) {
      try {
        const coords = editor.view.coordsAtPos(next.from);
        const rect = box.getBoundingClientRect();
        const left = Math.max(12, Math.min(rect.width - 302, coords.left - rect.left));
        const spaceBelow = rect.bottom - coords.bottom;
        const top =
          spaceBelow < 236
            ? Math.max(12, coords.top - rect.top + box.scrollTop - 196)
            : coords.bottom - rect.top + box.scrollTop + 6;
        setSlashPos({ top, left });
      } catch {
        /* Keep previous coordinates */
      }
    }
  };

  const ed = useEditor({
    extensions: [
      StarterKit,
      refExt,
      writerExt,
      Placeholder.configure({
        placeholder: () => placeholderRef.current,
        showOnlyCurrent: false,
      }),
    ],
    shouldRerenderOnTransaction: false,
    content: initialContent.current,
    editorProps: {
      attributes: {
        class: "moji-editor",
        role: "textbox",
        "aria-label": tr.body,
        "aria-multiline": "true",
        spellcheck: "false",
      },
    },
    onUpdate: ({ editor }) => {
      changeRef.current(chapterIdRef.current, { content: JSON.stringify(editor.getJSON()) });
      positionRef.current(chapterIdRef.current, editor.state.selection.from);
      if (scrollRef.current && !applyingScrollRef.current)
        scrollPosRef.current(chapterIdRef.current, scrollRef.current.scrollTop);
      typingRef.current?.();
      centerCursor(editor);
      refreshSlash(editor);
    },
    onSelectionUpdate: ({ editor }) => {
      if (restoringRef.current) return;
      positionRef.current(chapterIdRef.current, editor.state.selection.from);
      if (scrollRef.current && !applyingScrollRef.current)
        scrollPosRef.current(chapterIdRef.current, scrollRef.current.scrollTop);
      centerCursor(editor);
      refreshSlash(editor);
    },
    onBlur: () => {
      setTimeout(() => setSlash(null), 120);
    },
  });

  const pickSlashItem = (item: SlashChapter) => {
    if (!ed || ed.isDestroyed || !slash) return;
    ed.chain()
      .focus()
      .deleteRange({ from: slash.from, to: slash.to })
      .insertContent({
        type: "reference",
        attrs: { refType: "chapter", targetId: item.id, label: item.label, category: item.num },
      })
      .run();
    dismissedAtRef.current = null;
    setSlash(null);
  };

  slashStateRef.current = {
    slash,
    items: slashItems,
    index: slashIndex,
    pick: pickSlashItem,
  };

  useEffect(() => {
    if (!ed) return;
    ready(ed);
    return () => ready(null);
  }, [ed, ready]);

  // Synchronously swap ProseMirror EditorState BEFORE paint when switching project or chapter.
  // Keeps the editor DOM alive -> zero blank frame, fresh per-chapter undo history, exact cursor & scroll restore.
  useLayoutEffect(() => {
    if (!ed || ed.isDestroyed) return;
    chapterIdRef.current = c.id;
    const live = useStudio.getState().file ?? file!;
    const liveCh = live.chapters.find((x) => x.id === c.id) ?? c;
    const saved =
      live.lastEditingPosition?.chapterId === c.id
        ? live.lastEditingPosition.cursorPosition
        : liveCh.cursor;
    const savedScroll =
      live.lastEditingPosition?.chapterId === c.id &&
      typeof live.lastEditingPosition.scrollTop === "number"
        ? live.lastEditingPosition.scrollTop
        : typeof liveCh.scroll === "number"
          ? liveCh.scroll
          : undefined;
    const prev = syncedRef.current;

    let cancelled = false;
    let userInteracted = false;
    let raf1 = 0;
    let raf2 = 0;
    let clearGuardRaf = 0;
    const box = scrollRef.current;

    const cancelRestore = () => {
      userInteracted = true;
      applyingScrollRef.current = false;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      cancelAnimationFrame(clearGuardRaf);
    };

    const applyScroll = (top: number) => {
      if (!box || cancelled || userInteracted || searchRef.current) return;
      const clamped = Math.max(0, Math.round(top));
      applyingScrollRef.current = true;
      box.scrollTop = clamped;
      cancelAnimationFrame(clearGuardRaf);
      clearGuardRaf = requestAnimationFrame(() => {
        applyingScrollRef.current = false;
      });
    };

    const scrollCursorIntoView = (pos: number) => {
      if (ed.isDestroyed || cancelled || userInteracted || pos <= 1 || searchRef.current || !box) return;
      try {
        const coords = ed.view.coordsAtPos(pos);
        const rect = box.getBoundingClientRect();
        if (coords.bottom > rect.bottom - 36 || coords.top < rect.top + 20) {
          applyScroll(box.scrollTop + (coords.top - rect.top) - rect.height * 0.36);
        }
      } catch {
        /* Ignore transient coordinate errors */
      }
    };

    restoringRef.current = true;
    let target = 1;
    if (prev.ed === ed && prev.key !== null && prev.key !== docKey) {
      const doc = ed.schema.nodeFromJSON(JSON.parse(c.content));
      target = Math.min(doc.content.size, Math.max(1, saved || 1));
      const nextState = EditorState.create({
        doc,
        selection: Selection.near(doc.resolve(target)),
        plugins: ed.state.plugins,
      });
      ed.view.updateState(nextState);
      ed.emit("transaction", { editor: ed, transaction: nextState.tr });
      ed.emit("selectionUpdate", { editor: ed, transaction: nextState.tr });
      dismissedAtRef.current = null;
      setSlash(null);
    } else {
      target = Math.min(ed.state.doc.content.size, Math.max(1, saved || 1));
      const selection = Selection.near(ed.state.doc.resolve(target));
      ed.view.dispatch(ed.state.tr.setSelection(selection));
    }
    syncedRef.current = { ed, key: docKey };

    const focusWithoutScroll = () => {
      if (ed.isDestroyed || cancelled || searchRef.current || document.querySelector("dialog[open]")) return;
      ed.view.focus();
    };
    focusWithoutScroll();
    restoringRef.current = false;

    if (box) {
      box.addEventListener("wheel", cancelRestore, { passive: true });
      box.addEventListener("pointerdown", cancelRestore, { passive: true });
      box.addEventListener("touchstart", cancelRestore, { passive: true });
    }
    window.addEventListener("keydown", cancelRestore, { passive: true });

    if (!searchRef.current) {
      if (savedScroll !== undefined) {
        applyScroll(savedScroll);
        raf1 = requestAnimationFrame(() => {
          if (!ed.isDestroyed && !ed.view.hasFocus()) focusWithoutScroll();
          applyScroll(savedScroll);
          if (document.fonts && document.fonts.status !== "loaded") {
            void document.fonts.ready.then(() => {
              raf2 = requestAnimationFrame(() => applyScroll(savedScroll));
            });
          }
        });
      } else {
        applyScroll(0);
        raf1 = requestAnimationFrame(() => {
          if (!ed.isDestroyed && !ed.view.hasFocus()) focusWithoutScroll();
          if (target > 1) scrollCursorIntoView(target);
        });
      }
    }

    return () => {
      cancelled = true;
      applyingScrollRef.current = false;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      cancelAnimationFrame(clearGuardRaf);
      if (box) {
        box.removeEventListener("wheel", cancelRestore);
        box.removeEventListener("pointerdown", cancelRestore);
        box.removeEventListener("touchstart", cancelRestore);
      }
      window.removeEventListener("keydown", cancelRestore);
    };
  }, [ed, docKey]);

  // Refresh aria-label & placeholder immediately only when UI language actually changes.
  const prevLangRef = useRef(p.lang);
  useEffect(() => {
    if (!ed || ed.isDestroyed || prevLangRef.current === p.lang) return;
    prevLangRef.current = p.lang;
    ed.view.dom.setAttribute("aria-label", tr.body);
    ed.view.dispatch(ed.state.tr);
  }, [ed, p.lang, tr.body]);

  const activeSlashIdx = slashItems.length ? slashIndex % slashItems.length : 0;

  const openEditorContextMenu = (e: React.MouseEvent) => {
    if (!ed || ed.isDestroyed) return;
    const { from, to, empty } = ed.state.selection;
    const selectedText = empty ? "" : ed.state.doc.textBetween(from, to, "\n");
    const copySelection = () => {
      if (empty) return;
      ed.commands.focus();
      let copied = false;
      try {
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      }
      if (!copied) void writeClipboardText(selectedText);
    };
    openContextMenu(e, [
      {
        type: "strip",
        items: [
          {
            label: tr.boldShort,
            icon: <Bold />,
            active: ed.isActive("bold"),
            run: () => ed.chain().focus().toggleBold().run(),
          },
          {
            label: tr.italicShort,
            icon: <Italic />,
            active: ed.isActive("italic"),
            run: () => ed.chain().focus().toggleItalic().run(),
          },
          {
            label: tr.heading2,
            icon: <Heading2 />,
            active: ed.isActive("heading", { level: 2 }),
            run: () => ed.chain().focus().toggleHeading({ level: 2 }).run(),
          },
          {
            label: tr.quote,
            icon: <Quote />,
            active: ed.isActive("blockquote"),
            run: () => ed.chain().focus().toggleBlockquote().run(),
          },
          {
            label: tr.bulletList,
            icon: <List />,
            active: ed.isActive("bulletList"),
            run: () => ed.chain().focus().toggleBulletList().run(),
          },
        ],
      },
      { type: "sep" },
      {
        label: tr.cut,
        keys: `${modKey} X`,
        icon: <Scissors />,
        disabled: empty,
        run: () => {
          if (empty) return;
          copySelection();
          ed.chain().focus().deleteSelection().run();
        },
      },
      {
        label: tr.copy,
        keys: `${modKey} C`,
        icon: <Copy />,
        disabled: empty,
        run: copySelection,
      },
      {
        label: tr.paste,
        keys: `${modKey} V`,
        icon: <ClipboardPaste />,
        run: () => {
          ed.commands.focus();
          if (navigator.clipboard?.readText) {
            void navigator.clipboard
              .readText()
              .then((text) => {
                if (!text) return;
                const lines = text.replace(/\r\n?/g, "\n").split("\n");
                if (lines.length === 1) ed.chain().focus().insertContent(lines[0]).run();
                else
                  ed
                    .chain()
                    .focus()
                    .insertContent(
                      lines.map((line) =>
                        line
                          ? { type: "paragraph", content: [{ type: "text", text: line }] }
                          : { type: "paragraph" },
                      ),
                    )
                    .run();
              })
              .catch(() => {
                try {
                  if (document.execCommand("paste")) return;
                } catch {
                  /* ignore */
                }
                useStudio.getState().notify(tr.pasteFailed);
              });
            return;
          }
          try {
            if (document.execCommand("paste")) return;
          } catch {
            /* ignore */
          }
          useStudio.getState().notify(tr.pasteFailed);
        },
      },
      {
        label: tr.selectAll,
        keys: `${modKey} A`,
        icon: <TextSelect />,
        run: () => ed.chain().focus().selectAll().run(),
      },
      { type: "sep" },
      ...(onFind
        ? [{ label: tr.findAndReplace, keys: `${modKey} F`, icon: <Search />, run: onFind }]
        : []),
      ...(onSplit ? [{ label: tr.splitAtCursor, icon: <Scissors />, run: onSplit }] : []),
    ]);
  };

  return (
    <>
      {search !== null && ed && (
        <Find
          first={search}
          key={docKey + ":" + search}
          ed={ed}
          lang={p.lang}
          close={() => {
            close();
            ed.commands.focus();
          }}
        />
      )}
      <div
        ref={scrollRef}
        className="paperScroll"
        onScroll={(e) => {
          if (restoringRef.current || applyingScrollRef.current) return;
          scrollPosRef.current(chapterIdRef.current, e.currentTarget.scrollTop);
        }}
        onContextMenu={openEditorContextMenu}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) ed?.commands.focus();
        }}
      >
        {ed && <SelectionBubble ed={ed} lang={p.lang} scrollRef={scrollRef} />}
        {slash && slashItems.length > 0 && (
          <div
            className="slashMenu"
            role="listbox"
            aria-label={tr.slashListbox}
            style={{ top: slashPos.top, left: slashPos.left }}
            onMouseDown={(e) => e.preventDefault()}
          >
            <div className="slashHead">
              <span>{tr.slashHeader}</span>
              <small>{slash.query ? "/" + slash.query : tr.slashScope}</small>
            </div>
            <div className="slashList">
              {slashItems.map((item, i) => (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={i === activeSlashIdx}
                  className={i === activeSlashIdx ? "active" : ""}
                  onMouseMove={() => setSlashIndex(i)}
                  onClick={() => pickSlashItem(item)}
                >
                  <span className="slashBadge chapter">
                    <BookOpen />
                    {item.num}
                  </span>
                  <span className="slashMain">
                    <b>{item.label}</b>
                  </span>
                </button>
              ))}
            </div>
            <div className="slashFoot">{tr.slashFooter}</div>
          </div>
        )}
        <div
          className={
            "manuscript" +
            (p.indent ? " indent" : "") +
            (p.numbered ? " numbered" : "") +
            (p.focusBlock ? " focusBlock" : "")
          }
          style={
            {
              "--width": p.width + "px",
              "--size": p.size + "px",
              "--font": fonts[p.font],
              "--leading": p.line,
            } as CSSProperties
          }
        >
          <div className="chapterMeta">
            <button
              type="button"
              className="chapterIndex"
              aria-label={tr.chapterIndexLabel}
              title={tr.switchLabelModeTip}
              onClick={() => {
                const next: LabelMode = timeMode ? "index" : "time";
                if (single) onSetStandaloneLabelMode?.(next);
                else edit({ labelMode: next });
              }}
              onContextMenu={(e) => {
                const setMode = (mode: LabelMode) => {
                  if (single) onSetStandaloneLabelMode?.(mode);
                  else edit({ labelMode: mode });
                };
                openContextMenu(e, [
                  {
                    label: tr.labelIndexOption,
                    icon: <Hash />,
                    checked: !timeMode,
                    run: () => setMode("index"),
                  },
                  {
                    label: tr.labelTimeOption,
                    icon: <Clock3 />,
                    checked: timeMode,
                    run: () => setMode("time"),
                  },
                ]);
              }}
            >
              {timeMode
                ? formatTimestampLabel(single ? file!.project.createdAt : c.createdAt || file!.project.createdAt)
                : String(single ? standaloneIndex ?? 1 : file!.chapters.indexOf(c) + 1).padStart(2, "0")}
            </button>
          </div>
          <input
            className="chapterTitle"
            aria-label={single ? tr.docTitleLabel : tr.chapterTitleLabel}
            value={title}
            title={title}
            maxLength={200}
            onChange={(e) =>
              single ? edit({ name: e.target.value }) : change(c.id, { title: e.target.value })
            }
            onContextMenu={(e) => openInputContextMenu(e, e.currentTarget, p.lang)}
            placeholder={tr.titlePlaceholder}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" || (e.key === "ArrowDown" && !e.shiftKey)) {
                e.preventDefault();
                ed?.commands.focus("start");
              }
            }}
          />
          <EditorContent editor={ed} />
        </div>
      </div>
    </>
  );
}
