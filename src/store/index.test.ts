import { beforeEach, it, expect, vi, afterEach } from "vitest";
import * as disk from "../utils/storage";
import { useStudio } from "./index";
import { newFile, toDoc, serialize } from "../utils/manuscript";
import { example } from "../utils/examples";
const state = useStudio.getState;
beforeEach(async () => {
  localStorage.clear();
  await state().load();
});
afterEach(async () => {
  vi.restoreAllMocks();
  if (state().file) await state().leave();
});
it("does not mark newer edits saved when a previous disk write resolves", async () => {
  const f = newFile("夜", "novel");
  await state().create(f);
  const real = disk.saveProjectFile;
  function gate() {
    let resolve!: () => void;
    const promise = new Promise<void>((r) => {
      resolve = r;
    });
    return { resolve, promise };
  }
  const started = gate(),
    go = gate();
  vi.spyOn(disk, "saveProjectFile").mockImplementationOnce(async (file) => {
    started.resolve();
    await go.promise;
    await real(file);
  });
  const id = state().active;
  state().change(id, { content: toDoc("先") });
  const saving = state().save();
  await started.promise;
  state().change(id, { content: toDoc("先后") });
  go.resolve();
  expect(await saving).toBe(true);
  expect(state().saveState).toBe("unsaved");
  expect(state().file!.chapters[0].content).toContain("先后");
  await state().leave();
  const saved = await disk.loadProjectFile(f.project.id);
  expect(saved.chapters[0].content).toContain("先后");
  expect(state().library.dailyRecords[0].wordsWritten).toBe(2);
});
it("keeps the live editor open on a failed exit and can retry", async () => {
  const f = newFile("灯", "essay");
  await state().create(f);
  state().change(state().active, { content: toDoc("没有丢失") });
  vi.spyOn(disk, "saveProjectFile").mockRejectedValueOnce(new Error("disk full"));
  expect(await state().leave()).toBe(false);
  expect(state().saveState).toBe("error");
  expect(await state().leave()).toBe(true);
  expect(serialize(await disk.loadProjectFile(f.project.id), "txt")).toContain("没有丢失");
});
it("maintains independent reading and timeline order and remembers per-chapter positions", async () => {
  const f = example("novel");
  await state().create(f);
  const [a, b, c] = f.chapters;
  state().move(c.id, 1, true);
  expect(state().file!.chapters.map((ch) => ch.id)).toEqual(f.chapters.map((ch) => ch.id));
  state().position(a.id, 5);
  state().select(b.id);
  state().position(b.id, 7);
  state().move(b.id, 0, false);
  await state().leave();
  await state().open(f.project.id);
  const [b2, a2, c2] = state().file!.chapters;
  expect([b2.id, a2.id, c2.timelineOrder]).toEqual([b.id, a.id, 1]);
  expect([a2.cursor, b2.cursor]).toEqual([5, 7]);
  expect(state().active).toBe(b.id);
});
it("saves before splitting or deleting chapters and allows emptying a project with undo", async () => {
  const f = newFile("稿", "novel");
  await state().create(f);
  state().change(state().active, { content: toDoc("前后") });
  expect(state().split(2)).toBe(true);
  const saved = state().file!.chapters[1];
  state().cut(saved.id);
  expect(state().file!.chapters).toHaveLength(1);
  // Deleting the last entry in a project keeps the project empty (undoable)
  const first = state().file!.chapters[0];
  state().cut(first.id);
  expect(state().file!.chapters).toHaveLength(0);
  expect(state().active).toBe("");
  state().restoreChapter(first);
  state().restoreChapter(saved);
  await state().save(true);
  const versions = await disk.loadHistory(f.project.id);
  expect(versions.map((v) => v.label)).toEqual(["删除章节前", "删除章节前", "分章前"]);
  expect(versions[2].file.chapters[0].content).toContain("前后");
  expect(state().active).toBe(saved.id);
});
it("recovers an unindexed book without duplicating it, keeps the newest 12 backups", async () => {
  const f = example("essay");
  await disk.saveProjectFile(f);
  await state().load();
  await state().load();
  expect(state().library.projects).toHaveLength(1);
  for (let i = 0; i < 14; i++) await disk.backup(f, String(i));
  const snapshots = await disk.loadHistory(f.project.id);
  expect(snapshots).toHaveLength(12);
  expect(snapshots[0].label).toBe("13");
  await state().manage(f.project.id, { deletedAt: "2026-01-01" });
  expect(await disk.loadProjectFile(f.project.id)).toMatchObject({ project: { name: f.project.name } });
  await state().manage(f.project.id, "purge");
  await state().load();
  expect(state().library.projects).toHaveLength(0);
  expect(await disk.loadHistory(f.project.id)).toEqual([]);
});
it("resumes a split draft with both halves, its original title and notes after a fresh load", async () => {
  await state().blank();
  const id = state().file!.project.id;
  await state().blank();
  expect(state().file!.project.id).toBe(id);
  expect(state().library.projects).toHaveLength(0);
  const first = state().active;
  state().edit({ name: "电台" });
  state().change(first, { content: toDoc("序曲终曲"), notes: "第一段的备注", tags: ["清晨"] });
  expect(state().split(3)).toBe(true);
  const second = state().active;
  expect(await state().leave()).toBe(true);
  await state().load(true);
  const saved = state().file!;
  expect(saved.project).toMatchObject({ id, name: "电台", kind: "novel" });
  expect(state().active).toBe(second);
  expect(saved.chapters).toHaveLength(2);
  expect(saved.chapters[0]).toMatchObject({
    id: first,
    content: toDoc("序曲"),
    notes: "第一段的备注",
    tags: ["清晨"],
  });
  expect(saved.chapters[1]).toMatchObject({ id: second, content: toDoc("终曲") });
  const [snapshot] = await disk.loadHistory(id);
  expect(snapshot.file.project.kind).toBe("essay");
  expect(snapshot.file.chapters[0].content).toBe(toDoc("序曲终曲"));
});
it("defaults new project entries to empty titles, toggles label modes and per-entry stars on inactive projects", async () => {
  expect(await state().createProject("随记")).toBe(true);
  const projectA = state().file!.project.id;
  expect(state().file!.chapters[0].title).toBe("");
  state().add();
  expect(state().file!.chapters[1].title).toBe("");
  const secondId = state().file!.chapters[1].id;
  await state().toggleChapterStar(projectA, secondId);
  expect(state().file!.chapters[1].starred).toBe(true);

  // Switch to a second project so projectA becomes inactive on disk
  expect(await state().createProject("另一本", "time")).toBe(true);
  expect(state().file!.project.labelMode).toBe("time");
  const summaryA = state().library.projects.find((p) => p.id === projectA)!;
  expect(summaryA.starredChapters?.map((c) => c.id)).toEqual([secondId]);

  // Toggle inactive projectA to timestamp mode and unstar its second chapter without switching away
  await state().setLabelMode(projectA, "time");
  expect(state().library.projects.find((p) => p.id === projectA)?.labelMode).toBe("time");
  expect((await disk.loadProjectFile(projectA)).project.labelMode).toBe("time");

  await state().toggleChapterStar(projectA, secondId);
  expect(state().library.projects.find((p) => p.id === projectA)?.starredChapters).toBeUndefined();

  // Delete inactive projectA's second chapter cleanly with backup snapshot
  expect(await state().deleteChapterInProject(projectA, secondId)).toBe(true);
  expect((await disk.loadProjectFile(projectA)).chapters).toHaveLength(1);
  expect(state().file!.project.name).toBe("另一本");
});
it("leaves empty library on Home (file null) and createDoc persists standalone documents directly", async () => {
  await state().load(true);
  expect(state().file).toBeNull();
  expect(state().library.projects).toHaveLength(0);
  await state().createDoc();
  expect(state().file).not.toBeNull();
  expect(state().library.projects).toHaveLength(1);
  await state().createDoc();
  expect(state().library.projects).toHaveLength(2);
});
it("persists per-chapter scroll and cursor positions silently via saveView without bumping updatedAt", async () => {
  expect(await state().createProject("长文")).toBe(true);
  const projectId = state().file!.project.id;
  const ch1 = state().file!.chapters[0].id;
  state().add();
  const ch2 = state().file!.chapters[1].id;
  await state().save(true);
  const updatedBefore = state().file!.project.updatedAt;

  // Scroll ch2 and switch back to ch1, scroll ch1, flush silently via saveView
  state().position(ch2, 12);
  state().scroll(ch2, 920);
  state().select(ch1);
  state().scroll(ch1, 460);
  await state().saveView();

  expect(state().saveState).toBe("saved");
  const onDisk = await disk.loadProjectFile(projectId);
  expect(onDisk.project.updatedAt).toBe(updatedBefore);
  expect(onDisk.lastEditingPosition).toEqual({
    chapterId: ch1,
    cursorPosition: 1,
    scrollTop: 460,
  });
  expect(onDisk.chapters.find((c) => c.id === ch1)?.scroll).toBe(460);
  expect(onDisk.chapters.find((c) => c.id === ch2)?.scroll).toBe(920);

  // Leave and open ch2 directly -> restores ch2's own saved scrollTop & cursor
  await state().leave();
  await state().open(projectId, ch2);
  expect(state().active).toBe(ch2);
  expect(state().file!.lastEditingPosition).toEqual({
    chapterId: ch2,
    cursorPosition: 12,
    scrollTop: 920,
  });
});
