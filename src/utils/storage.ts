import { isTauri } from "@tauri-apps/api/core";
import { homeDir, resolve } from "@tauri-apps/api/path";
import { save } from "@tauri-apps/plugin-dialog";
import {
  BaseDirectory,
  exists,
  mkdir,
  readDir,
  readTextFile,
  remove,
  rename,
  writeTextFile,
} from "@tauri-apps/plugin-fs";
import type { LibraryData, ProjectFile, Snapshot } from "../types";
import { summarize, validateFile } from "./manuscript";
import { t } from "./i18n";

const dir = ".moji/projects",
  baseDir = BaseDirectory.Home;
const folder = { baseDir };
const valid = (id: string) => {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error(t().invalidDocId);
  return id;
};
function location(id?: string, history = false) {
  const suffix = history ? ".history" : "";
  return id === undefined
    ? { path: ".moji/library.json", key: "moji:library" }
    : { path: dir + "/" + valid(id) + suffix + ".json", key: "moji:project:" + id + suffix };
}
async function read<T>(id?: string, history = false): Promise<T | null> {
  const { key, path } = location(id, history);
  const raw = isTauri()
    ? (await exists(path, folder))
      ? await readTextFile(path, folder)
      : null
    : localStorage.getItem(key);
  return raw === null ? null : JSON.parse(raw);
}
async function write(data: unknown, id?: string, history = false) {
  const { key, path } = location(id, history);
  const raw = JSON.stringify(data);
  if (!isTauri()) {
    localStorage.setItem(key, raw);
    return;
  }
  await mkdir(dir, { baseDir, recursive: true });
  const temp = path + ".tmp";
  await writeTextFile(temp, raw, folder);
  await rename(temp, path, { oldPathBaseDir: baseDir, newPathBaseDir: baseDir });
}
export async function projectPath(id: string) {
  return isTauri() ? resolve(await homeDir(), location(id).path) : t().browserLocalStorage;
}
// Browser unload cannot wait for an asynchronous transaction.
export function saveBrowserCopy(file: ProjectFile, library: LibraryData) {
  if (isTauri()) throw new Error(t().desktopFsOnly);
  localStorage.setItem(location(file.project.id).key, JSON.stringify(file));
  localStorage.setItem(location().key, JSON.stringify(library));
}
export const saveProjectFile = (file: ProjectFile) => write(file, file.project.id);
export const saveLibraryData = (data: LibraryData) => write(data);
export async function loadProjectFile(id: string) {
  const raw = await read<ProjectFile>(id);
  if (!raw) throw new Error(t().docNotFound);
  if (raw.project?.id !== id) throw new Error(t().docIdMismatch);
  return validateFile(raw);
}
export async function loadLibraryData(): Promise<LibraryData> {
  if (isTauri()) await mkdir(dir, { baseDir, recursive: true });
  const lib = (await read<LibraryData>()) ?? { projects: [], sessions: [], dailyRecords: [] };
  if (
    ![lib.projects, lib.sessions, lib.dailyRecords].every(Array.isArray) ||
    lib.projects.some(
      (p) =>
        !p ||
        typeof p.id !== "string" ||
        typeof p.name !== "string" ||
        typeof p.updatedAt !== "string" ||
        !Number.isFinite(p.totalWords),
    )
  )
    throw new Error(t().libraryCorrupt);
  const ids = isTauri()
    ? (await readDir(dir, folder))
        .filter((i) => i.isFile && /^[\w-]+\.json$/.test(i.name))
        .map((i) => i.name.slice(0, -5))
    : Object.keys(localStorage)
        .filter((i) => /^moji:project:[\w-]+$/.test(i))
        .map((i) => i.slice(13));
  const known = new Set(lib.projects.map((p) => p.id));
  for (const id of ids) {
    if (known.has(id)) continue;
    try {
      lib.projects.push(summarize(await loadProjectFile(id)));
    } catch {
      console.warn("无法恢复未索引的文稿", id);
    }
  }
  lib.projects.sort((a, b) =>
    (b.lastOpenedAt ?? b.updatedAt).localeCompare(a.lastOpenedAt ?? a.updatedAt),
  );
  return lib;
}
export async function loadHistory(id: string) {
  const entries = (await read<Snapshot[]>(id, true)) ?? [];
  if (
    !Array.isArray(entries) ||
    entries.some((s) => !s?.file?.project || !Array.isArray(s.file.chapters))
  )
    throw new Error(t().historyCorrupt);
  return entries;
}
export async function backup(file: ProjectFile, label: string) {
  const list = await loadHistory(file.project.id);
  if (
    (label === "自动备份" || label === "Auto backup") &&
    list[0]?.file.project.updatedAt === file.project.updatedAt
  )
    return;
  const updated = [{ at: new Date().toISOString(), file, label }, ...list].slice(0, 12);
  await write(updated, file.project.id, true);
}
export async function deleteProjectFile(id: string) {
  for (const history of [true, false]) {
    const { key, path } = location(id, history);
    if (!isTauri()) {
      localStorage.removeItem(key);
      continue;
    }
    if (await exists(path, folder)) await remove(path, folder);
  }
}
export async function exportFile(name: string, ext: string, text: string) {
  const filename =
    (name.trim() || t().untitledDoc).replace(/[\\/:*?"<>|]/g, "_").slice(0, 100) + "." + ext;
  if (isTauri()) {
    const target = await save({
      defaultPath: filename,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    if (!target) return false;
    if (/[\\/]\.moji[\\/]/i.test(target)) throw new Error(t().exportOutsideLibrary);
    await writeTextFile(target, text);
  } else {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 3000);
  }
  return true;
}
