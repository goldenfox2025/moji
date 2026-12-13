import { useMemo } from "react";
import { FileUp, Folder, FolderPlus, SquarePen, Star, Trash2 } from "lucide-react";
import { useStudio } from "../store";
import {
  dateLabel,
  format,
  formatShortDateLabel,
  isFolderSummary,
  standaloneOrderMap,
} from "../utils/manuscript";
import { modKey, t, type Lang } from "../utils/i18n";
import type { LabelMode } from "../types";

export function Home({
  lang,
  standaloneLabelMode,
  onNewDoc,
  onNewProject,
  onImport,
  onOpen,
  onOpenTrash,
}: {
  lang: Lang;
  standaloneLabelMode: LabelMode;
  onNewDoc: () => void;
  onNewProject: () => void;
  onImport: () => void;
  onOpen: (id: string) => void;
  onOpenTrash: () => void;
}) {
  const tr = t(lang);
  const projects = useStudio((s) => s.library.projects);
  const live = useMemo(() => projects.filter((p) => !p.deletedAt), [projects]);
  const trashedCount = projects.length - live.length;
  const standaloneTime = standaloneLabelMode === "time";
  const standaloneIndex = useMemo(() => standaloneOrderMap(live), [live]);
  const recent = useMemo(
    () =>
      live
        .slice()
        .sort((a, b) => (b.lastOpenedAt || b.updatedAt).localeCompare(a.lastOpenedAt || a.updatedAt))
        .slice(0, 6),
    [live],
  );
  const totalWords = useMemo(() => live.reduce((sum, p) => sum + p.totalWords, 0), [live]);

  return (
    <div className="homeCanvas">
      <div className="homeInner">
        <div className="homeHead">
          <div className="homeMark">
            <img src="/studio.svg" alt="" />
          </div>
          <div className="homeIntro">
            <h1>{tr.appName}</h1>
            <p>{tr.homeSubtitle}</p>
          </div>
        </div>

        <div className="homeActions">
          <button type="button" className="homeAction primaryAction" onClick={onNewDoc}>
            <SquarePen />
            <span>
              <b>{tr.newDoc}</b>
              <small>{tr.homeNewDocHint}</small>
            </span>
            <kbd>{modKey} N</kbd>
          </button>
          <button type="button" className="homeAction" onClick={onNewProject}>
            <FolderPlus />
            <span>
              <b>{tr.newProject}</b>
              <small>{tr.homeNewProjectHint}</small>
            </span>
          </button>
          <button type="button" className="homeAction" onClick={onImport}>
            <FileUp />
            <span>
              <b>{tr.importDoc}</b>
              <small>{tr.homeImportHint}</small>
            </span>
            <kbd>{modKey} O</kbd>
          </button>
        </div>

        {recent.length > 0 && (
          <section className="homeSection">
            <div className="homeSectionHead">
              <span>{tr.homeRecent}</span>
              <small>{tr.homeStats(live.length, format(totalWords, lang))}</small>
            </div>
            <div className="homeList">
              {recent.map((b) => {
                const isFolder = isFolderSummary(b);
                return (
                  <button type="button" key={b.id} className="homeRow" onClick={() => onOpen(b.id)}>
                    <span className="homeNo">
                      {isFolder ? (
                        <Folder />
                      ) : standaloneTime ? (
                        formatShortDateLabel(b.createdAt || b.updatedAt)
                      ) : (
                        String(standaloneIndex.get(b.id) ?? 1).padStart(2, "0")
                      )}
                    </span>
                    <b>{b.name}</b>
                    {b.starred && <Star className="homeStar" />}
                    <small>
                      {isFolder ? tr.homeEntriesCount(b.chapterCount) + " · " : ""}
                      {tr.charsUnit(format(b.totalWords, lang))}
                    </small>
                    <time>{dateLabel(b.updatedAt, lang)}</time>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {trashedCount > 0 && (
          <div className="homeFoot">
            <button type="button" className="homeTrashLink" onClick={onOpenTrash}>
              <Trash2 />
              {tr.homeTrashHint(trashedCount)}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
