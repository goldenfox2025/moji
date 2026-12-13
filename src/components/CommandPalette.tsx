import { useLayoutEffect, useState, useRef, type ReactNode } from "react";
import { ArrowDown, ArrowUp, BookOpen, CornerDownLeft, FileText, Search, Terminal } from "lucide-react";
import { Modal } from "./Common";
import { useStudio } from "../store";
import { chapterBadge, chapterLabel } from "../utils/manuscript";
import { t, type Lang } from "../utils/i18n";

export type Command = {
  label: string;
  keywords?: string;
  keys?: string;
  icon?: ReactNode;
  run: () => void;
};

export function CommandPalette({
  lang,
  commands,
  jump,
  close,
}: {
  lang: Lang;
  commands: Command[];
  jump: (id: string) => void;
  close: () => void;
}) {
  const tr = t(lang);
  const file = useStudio((s) => s.file);
  const multi = !!file && file.project.kind !== "essay";
  const [query, search] = useState("");
  const [index, choose] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const q = query.trim().toLowerCase();
  const onlyCommands = q.startsWith(">");
  const needle = q.replace(/^>\s*/, "");
  const matched = commands.filter(
    (c) =>
      (!onlyCommands || c.keys !== tr.docBadge) &&
      (c.label.toLowerCase().includes(needle) ||
        (c.keywords ? c.keywords.toLowerCase().includes(needle) : false)),
  );
  const timeMode = file?.project.labelMode === "time";
  const chapters: Command[] =
    !file || !multi || onlyCommands
      ? []
      : file.chapters.flatMap((c, i) => {
          const badge = chapterBadge(c, i, timeMode);
          const label = chapterLabel(c, lang);
          if (
            q &&
            String(i + 1) !== q &&
            badge.toLowerCase() !== q &&
            !label.toLowerCase().includes(q)
          )
            return [];
          return [
            {
              label,
              keys: badge,
              icon: <BookOpen />,
              run: () => jump(c.id),
            },
          ];
        });
  const rows = q ? [...chapters, ...matched] : [...matched, ...chapters];
  const active = rows[index];
  useLayoutEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: "nearest" });
  }, [query, index]);
  function run(item: Command) {
    close();
    item.run();
  }
  return (
    <Modal title={tr.commandPalette} close={close} wide>
      <div className="palette">
        <div className="row commandSearch">
          <Search />
          <input
            data-initial
            role="combobox"
            autoComplete="off"
            aria-label={tr.searchCommandAria}
            aria-expanded="true"
            aria-controls="commandResults"
            aria-activedescendant={active ? "cmd-" + index : undefined}
            value={query}
            placeholder={multi ? tr.palettePlaceholderMulti : tr.palettePlaceholderSingle}
            onChange={(e) => {
              choose(0);
              search(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || !active) return;
              if (e.key === "Enter") {
                e.preventDefault();
                run(active);
              }
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                choose((index + (e.key === "ArrowUp" ? -1 : 1) + rows.length) % rows.length);
              }
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div
          className="commandResults"
          role="listbox"
          id="commandResults"
          ref={list}
          aria-label={tr.searchResultsAria}
        >
          {rows.map((item, i) => (
            <button
              key={i}
              id={"cmd-" + i}
              type="button"
              role="option"
              aria-selected={index === i}
              tabIndex={-1}
              onMouseMove={() => choose(i)}
              onClick={() => run(item)}
            >
              {item.icon ?? (item.keys === tr.docBadge ? <FileText /> : <Terminal />)}
              <span>{item.label}</span>
              {item.keys && <kbd>{item.keys}</kbd>}
            </button>
          ))}
          {!rows.length && <p className="empty">{tr.paletteNoResults}</p>}
        </div>
        <div className="commandHelp">
          <ArrowUp />
          <ArrowDown />
          {tr.paletteSelect} <CornerDownLeft />
          {tr.paletteRun} {multi && <span>{tr.paletteCommandsOnly}</span>}
        </div>
      </div>
    </Modal>
  );
}
