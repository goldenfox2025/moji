import { memo, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Clock3,
  Copy,
  FileText,
  GripVertical,
  Hash,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useStudio } from "../store";
import type { Chapter } from "../types";
import { extractPlainTextFromSerializedContent as plain, getChapterStats } from "../utils/wordCount";
import { chapterBadge, chapterLabel, format, formatTimestampLabel } from "../utils/manuscript";
import { modKey, t, type Lang } from "../utils/i18n";
import { Icon, Modal } from "./Common";
import { openContextMenu, writeClipboardText } from "./ContextMenu";

type Choose = (id: string, q?: string) => void;
type RowProps = {
  lang: Lang;
  embedded: boolean;
  filtered: boolean;
  select: Choose;
  confirm: (c: Chapter) => void;
  add: () => void;
  query: string;
};
type EntriesProps = RowProps & { ids: string[] };

const Entries = memo(
  function Entries({ ids, ...props }: EntriesProps) {
    const move = useStudio((s) => s.move);
    const sensors = useSensors(
      useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
      useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    );

    return (
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (over && !props.filtered) move(String(active.id), ids.indexOf(String(over.id)), false);
        }}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          {ids.map((id, index) => (
            <Entry key={id} id={id} index={index} total={ids.length} {...props} />
          ))}
        </SortableContext>
      </DndContext>
    );
  },
  (a, b) =>
    a.lang === b.lang &&
    a.embedded === b.embedded &&
    a.filtered === b.filtered &&
    a.query === b.query &&
    a.select === b.select &&
    a.confirm === b.confirm &&
    a.add === b.add &&
    a.ids.length === b.ids.length &&
    a.ids.every((id, i) => b.ids[i] === id),
);

function Entry({
  id,
  index,
  total,
  lang,
  embedded,
  filtered,
  select,
  confirm,
  add,
  query,
}: RowProps & { id: string; index: number; total: number }) {
  const tr = t(lang);
  const current = useStudio((s) => s.active === id);
  const timeMode = useStudio((s) => s.file?.project.labelMode === "time");
  const c = useStudio((s) => {
    const chapters = s.file?.chapters;
    return chapters?.[index]?.id === id ? chapters[index] : chapters?.find((ch) => ch.id === id);
  });
  const reorder = useStudio((s) => s.move);
  const move = (to: number) => reorder(id, to, false);
  const { attributes, listeners, transform, transition, setNodeRef, isDragging } = useSortable({
    id,
    disabled: filtered,
  });

  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (current) ref.current?.scrollIntoView({ block: "nearest" });
  }, [current]);
  if (!c) return null;
  const title = chapterLabel(c, lang);
  const untitled = !c.title.trim() && !plain(c.content).trim();
  const focusTitle = () => {
    if (!current) select(c.id);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".chapterTitle")?.select()),
    );
  };
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={
        "entry" +
        (current ? " current" : "") +
        (c.starred ? " isStarred" : "") +
        (isDragging ? " dragging" : "")
      }
      onContextMenu={(e) => {
        const { edit, notify, toggleChapterStar } = useStudio.getState();
        openContextMenu(e, [
          ...(!current
            ? [
                {
                  label: tr.openItem,
                  icon: <FileText />,
                  run: () => select(c.id),
                },
              ]
            : []),
          { label: tr.rename, icon: <Pencil />, run: focusTitle },
          {
            label: c.starred ? tr.unstarDoc : tr.starDoc,
            icon: <Star />,
            starred: !!c.starred,
            run: () => void toggleChapterStar(c.projectId, c.id),
          },
          {
            label: tr.copyChapterText,
            icon: <Copy />,
            run: () => {
              const text = plain(c.content);
              void writeClipboardText(text).then((ok) => {
                if (ok) notify(tr.copiedNotice);
              });
            },
          },
          { type: "sep" },
          ...(!filtered
            ? [
                {
                  label: tr.moveUp,
                  icon: <ArrowUp />,
                  disabled: !index,
                  run: () => move(index - 1),
                },
                {
                  label: tr.moveDown,
                  icon: <ArrowDown />,
                  disabled: index + 1 === total,
                  run: () => move(index + 1),
                },
              ]
            : []),
          { label: tr.newPage, icon: <Plus />, run: add },
          { type: "sep" },
          {
            label: tr.labelIndexOption,
            icon: <Hash />,
            checked: !timeMode,
            run: () => edit({ labelMode: "index" }),
          },
          {
            label: tr.labelTimeOption,
            icon: <Clock3 />,
            checked: timeMode,
            run: () => edit({ labelMode: "time" }),
          },
          { type: "sep" },
          {
            label: tr.deleteItem,
            icon: <Trash2 />,
            danger: true,
            disabled: total <= 1 && !filtered,
            run: () => confirm(c),
          },
        ]);
      }}
    >
      {!filtered && (
        <button
          {...attributes}
          {...listeners}
          aria-label={tr.dragToReorder(title)}
          className="grip"
          title={tr.dragHint}
        >
          <GripVertical />
        </button>
      )}
      <button
        ref={ref}
        className="chapter"
        aria-current={current ? "page" : undefined}
        title={timeMode ? formatTimestampLabel(c.createdAt) + " · " + title : title}
        onClick={() =>
          select(c.id, query && chapterText(c).includes(query.toLowerCase()) ? query : undefined)
        }
        onKeyDown={(e) => {
          if (e.altKey && !filtered && ["ArrowDown", "ArrowUp"].includes(e.key)) {
            e.preventDefault();
            move(index + (e.key === "ArrowDown" ? 1 : -1));
          }
        }}
      >
        <span className="chapterNo">{chapterBadge(c, c.sortOrder, timeMode)}</span>
        <b className={untitled ? "untitled" : undefined}>{title}</b>
        <small>{tr.charsUnit(format(getChapterStats(c).totalChars, lang))}</small>
      </button>
      <div className="entryActions">
        {!embedded && (
          <Icon label={tr.deleteChapter} disabled={total <= 1 && !filtered} onClick={() => confirm(c)}>
            <Trash2 />
          </Icon>
        )}
        <Icon
          className={c.starred ? "starredBtn" : ""}
          aria-pressed={!!c.starred}
          label={c.starred ? tr.unstarDoc : tr.starDoc}
          onClick={() => void useStudio.getState().toggleChapterStar(c.projectId, c.id)}
        >
          <Star />
        </Icon>
      </div>
    </div>
  );
}

const textIndex = new WeakMap<Chapter, string>();
function chapterText(c: Chapter) {
  let data = textIndex.get(c);
  if (data === undefined) {
    data = plain(c.content).toLowerCase();
    textIndex.set(c, data);
  }
  return data;
}

export function ChapterList({
  lang,
  select,
  close,
  add,
  embedded = false,
}: {
  lang: Lang;
  embedded?: boolean;
  select: (id: string, q?: string) => void;
  close: () => void;
  add: () => void;
}) {
  const tr = t(lang);
  const { file, cut } = useStudio();
  const [query, search] = useState("");
  const [remove, confirm] = useState<Chapter>();
  const chapters = file!.chapters;
  const q = query.trim().toLowerCase();
  const list = chapters.filter(
    (c) =>
      !q ||
      chapterLabel(c, lang).toLowerCase().includes(q) ||
      chapterText(c).includes(q),
  );
  const filtered = !!q;
  return (
    <aside className={embedded ? "chapters treeChildren" : "chapters pane detailed"}>
      {!embedded && (
        <>
          <label className="search">
            <Search />
            <input
              placeholder={tr.searchChapters}
              aria-label={tr.searchChapters}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {query && (
              <Icon label={tr.clearSearch} onClick={() => search("")}>
                <X />
              </Icon>
            )}
          </label>
          <div className="chLabel">
            <span>{tr.chaptersCount(list.length)}</span>
            <Icon label={tr.collapseOutline} className="smallOnly" onClick={close}>
              <X />
            </Icon>
          </div>
        </>
      )}
      <div className="chScroll">
        <Entries
          lang={lang}
          embedded={embedded}
          ids={list.map((c) => c.id)}
          filtered={filtered}
          select={select}
          confirm={confirm}
          add={add}
          query={query.trim()}
        />
        {!list.length && (
          <div className="empty">
            <p>{filtered ? tr.noMatchingChapters : tr.noChapters}</p>
            {filtered && (
              <button className="outline" onClick={() => search("")}>
                {tr.clearFilter}
              </button>
            )}
          </div>
        )}
      </div>
      {!embedded && (
        <button
          className="newChapter"
          onClick={() => {
            search("");
            add();
          }}
        >
          <Plus />
          {tr.newChapter}
          <kbd>{modKey} ⇧ N</kbd>
        </button>
      )}
      {remove && (
        <Modal title={tr.deleteChapterTitle} close={() => confirm(undefined)}>
          <p className="confirmLine">
            {chapters.length > 1 ? (
              <>
                {tr.deleteChapterBefore}
                <span className="nameChip">{chapterLabel(remove, lang)}</span>
                {tr.deleteChapterAfter}
              </>
            ) : (
              tr.keepOneChapter
            )}
          </p>
          <footer>
            <button data-initial onClick={() => confirm(undefined)}>
              {tr.cancel}
            </button>
            {chapters.length > 1 && (
              <button
                className="danger"
                onClick={() => {
                  cut(remove.id);
                  confirm(undefined);
                }}
              >
                {tr.deleteChapter}
              </button>
            )}
          </footer>
        </Modal>
      )}
    </aside>
  );
}
