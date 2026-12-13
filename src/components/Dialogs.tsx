import { useEffect, useState } from "react";
import { Clock3, Copy, Download, Files, Hash, History, Save } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { Modal } from "./Common";
import { message, useStudio } from "../store";
import { exportFile, loadHistory } from "../utils/storage";
import {
  chapterLabel,
  draftName,
  copyFile,
  format,
  serialize,
  summarize,
  type ExportKind,
} from "../utils/manuscript";
import { t, type Lang } from "../utils/i18n";
import type { LabelMode, Snapshot } from "../types";

export type DialogName = "metadata" | "export" | "history" | "keys" | "newProject";
export function Dialogs({
  name,
  lang,
  standaloneLabelMode = "index",
  onSetStandaloneLabelMode,
  close,
}: {
  name: DialogName;
  lang: Lang;
  standaloneLabelMode?: LabelMode;
  onSetStandaloneLabelMode?: (mode: LabelMode) => void;
  close: () => void;
}) {
  const tr = t(lang);
  const { file, library, active, edit, path, checkpoint, leave, createProject, notify } = useStudio();
  const f = file,
    book = f?.project ?? null,
    single = !book || book.kind === "essay";
  const [kind, setKind] = useState<ExportKind>("txt"),
    [singleChapter, setSingleChapter] = useState(false);
  const [history, list] = useState<Snapshot[]>([]),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const currentLabelMode: LabelMode = single
    ? standaloneLabelMode
    : book?.labelMode === "time"
      ? "time"
      : "index";
  const [meta, update] = useState({
    name: book?.name ?? "",
    author: book?.author ?? "",
    description: book?.description ?? "",
    labelMode: currentLabelMode,
  });
  const [proj, setProj] = useState({ name: "", labelMode: "index" as LabelMode });
  useEffect(() => {
    if (name === "history" && book)
      loadHistory(book.id)
        .then(list)
        .catch((e) => fail(message(e)));
  }, [name, book?.id]);
  async function run(action: () => Promise<void>) {
    lock(true);
    fail("");
    try {
      await action();
    } catch (e) {
      fail(message(e));
    } finally {
      lock(false);
    }
  }
  const issue = error && <p role="alert">{error}</p>;
  if (name === "newProject")
    return (
      <Modal title={tr.newProject} close={close}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!proj.name.trim() || busy) return;
            void run(async () => {
              if (await createProject(proj.name.trim(), proj.labelMode)) close();
            });
          }}
        >
          <label className="field">
            {tr.projectNameField}
            <input
              data-initial
              maxLength={120}
              placeholder={tr.projectNamePlaceholder}
              value={proj.name}
              onChange={(e) => setProj({ ...proj, name: e.target.value })}
            />
          </label>
          <div className="field">
            {tr.headerLabelField}
            <div className="seg">
              <button
                type="button"
                className={proj.labelMode === "index" ? "selected" : ""}
                onClick={() => setProj({ ...proj, labelMode: "index" })}
              >
                <Hash />
                {tr.headerLabelIndex}
              </button>
              <button
                type="button"
                className={proj.labelMode === "time" ? "selected" : ""}
                onClick={() => setProj({ ...proj, labelMode: "time" })}
              >
                <Clock3 />
                {tr.headerLabelTime}
              </button>
            </div>
          </div>
          {issue}
          <footer>
            <button type="button" onClick={close}>
              {tr.cancel}
            </button>
            <button className="primary" disabled={busy || !proj.name.trim()}>
              {tr.createBtn}
            </button>
          </footer>
        </form>
      </Modal>
    );
  if (name === "keys")
    return (
      <Modal title={tr.shortcuts} close={close}>
        {tr.shortcutRows
          .filter(([k]) => !single || (k !== "切换章节" && k !== "Switch Chapter"))
          .map(([k, v]) => (
            <div className="opt" key={k}>
              {k}
              <kbd>{v}</kbd>
            </div>
          ))}
      </Modal>
    );
  if (!f || !book) return null;
  if (name === "metadata")
    return (
      <Modal title={single ? tr.docInfo : tr.projectInfo} close={close}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (single) {
              if (meta.labelMode !== standaloneLabelMode) onSetStandaloneLabelMode?.(meta.labelMode);
              if (
                meta.name.trim() !== book.name ||
                meta.author !== book.author ||
                meta.description !== book.description
              )
                edit({ name: meta.name.trim(), author: meta.author, description: meta.description });
            } else if (
              meta.name.trim() !== book.name ||
              meta.author !== book.author ||
              meta.description !== book.description ||
              meta.labelMode !== (book.labelMode === "time" ? "time" : "index")
            ) {
              edit({ ...meta, name: meta.name.trim() });
            }
            close();
          }}
        >
          <label className="field">
            {single ? tr.docNameField : tr.projectNameField}
            <input
              data-initial
              placeholder={single ? tr.docNamePlaceholder : tr.projectNamePlaceholder}
              value={meta.name}
              onChange={(e) => update({ ...meta, name: e.target.value })}
            />
          </label>
          <label className="field">
            {tr.authorField}
            <input value={meta.author} onChange={(e) => update({ ...meta, author: e.target.value })} />
          </label>
          <label className="field">
            {tr.notesField}
            <textarea
              rows={4}
              value={meta.description}
              onChange={(e) => update({ ...meta, description: e.target.value })}
            />
          </label>

          <div className="field">
            {tr.headerLabelField}
            <div className="seg">
              <button
                type="button"
                className={meta.labelMode === "index" ? "selected" : ""}
                onClick={() => update({ ...meta, labelMode: "index" })}
              >
                <Hash />
                {tr.headerLabelIndex}
              </button>
              <button
                type="button"
                className={meta.labelMode === "time" ? "selected" : ""}
                onClick={() => update({ ...meta, labelMode: "time" })}
              >
                <Clock3 />
                {tr.headerLabelTime}
              </button>
            </div>
          </div>

          <div className="path">{path}</div>
          {isTauri() && library.projects.some((p) => p.id === book.id) && (
            <button
              className="plain"
              type="button"
              onClick={() => void run(async () => revealItemInDir(path))}
            >
              {tr.revealInFolder}
            </button>
          )}
          {issue}
          <footer>
            <button type="button" onClick={close}>
              {tr.cancel}
            </button>
            <button className="primary">{tr.done}</button>
          </footer>
        </form>
      </Modal>
    );
  if (name === "history")
    return (
      <Modal title={tr.versionHistory} close={close} wide>
        <p className="muted">{tr.historyHint}</p>
        <button
          disabled={busy}
          className="outline"
          onClick={() =>
            void run(async () => {
              await checkpoint();
              list(await loadHistory(book.id));
            })
          }
        >
          <Save />
          {tr.saveSnapshotNow}
        </button>
        {issue}
        {!history.length && (
          <div className="empty">
            <History />
            {tr.noSnapshots}
          </div>
        )}
        {history.map((s) => (
          <div className="version" key={s.at}>
            <Clock3 />
            <div>
              <b>{new Date(s.at).toLocaleString(lang === "en" ? "en-US" : "zh-CN")}</b>
              <small>
                {s.label} · {tr.charsUnit(format(summarize(s.file).totalWords, lang))}
              </small>
            </div>
            <button
              className="outline"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const copy = copyFile(s.file, s.file.project.name + tr.recoveredSuffix);
                  if (await leave(copy, true)) close();
                })
              }
            >
              <Copy />
              {tr.restoreAsCopy}
            </button>
          </div>
        ))}
      </Modal>
    );
  const one = singleChapter && kind !== "json" && !single;
  return (
    <Modal title={tr.exportDoc} close={close}>
      <div className="field">
        {tr.exportFormat}
        <select
          aria-label={tr.exportFormat}
          value={kind}
          onChange={(e) => setKind(e.target.value as ExportKind)}
        >
          <option value="txt">{tr.exportTxt}</option>
          <option value="md">{tr.exportMd}</option>
          <option value="json">{tr.exportJson}</option>
        </select>
      </div>
      {kind !== "json" && !single && (
        <div className="seg">
          <button
            className={!singleChapter ? "selected" : ""}
            onClick={() => setSingleChapter(false)}
          >
            <Files />
            {tr.exportFull}
          </button>
          <button className={singleChapter ? "selected" : ""} onClick={() => setSingleChapter(true)}>
            {tr.exportCurrentChapter}
          </button>
        </div>
      )}
      <p className="hint">{kind === "json" ? tr.exportJsonHint : tr.exportTextHint}</p>
      {issue}
      <footer>
        <button onClick={close}>{tr.cancel}</button>
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              if (
                await exportFile(
                  (one
                    ? (() => {
                        const hit = f.chapters.find((c) => c.id === active);
                        return hit ? chapterLabel(hit, lang) : "";
                      })()
                    : draftName(f, lang)) || tr.fallbackExportName,
                  kind,
                  serialize(useStudio.getState().currentDraft(), kind, one ? active : undefined),
                )
              ) {
                notify(tr.exportedNotice(kind.toUpperCase()));
                close();
              }
            })
          }
        >
          <Download />
          {tr.exportBtn}
        </button>
      </footer>
    </Modal>
  );
}
