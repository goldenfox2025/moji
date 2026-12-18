import { example } from "../src/utils/examples";
import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
const body = (p: Page) => p.getByRole("textbox", { name: "正文", exact: true });
const more = async (p: Page, name: string) => {
  await button(p, "更多操作").click();
  await button(p, name).click();
};
const write = async (p: Page, text: string) => {
  await body(p).focus();
  await p.keyboard.press("Control+End");
  await p.keyboard.insertText(text);
};
const multiChapter = async (p: Page) => {
  await p.locator("#importFile").setInputFiles({
    name: "old.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(example("novel"))),
  });
  await button(p, "导入并打开").click();
  await expect(body(p)).toContainText("白露渡");
};
const startDoc = async (p: Page) => {
  await p.locator(".homeAction.primaryAction").click();
  await expect(body(p)).toBeVisible();
};
test.beforeEach(async ({ page: p }) => {
  p.on("pageerror", (error) => {
    throw error;
  });
  await p.goto("/");
  await expect(p.locator(".homeCanvas")).toBeVisible();
});
test("multi-chapter: create, switch rapidly without remount, reload, find, replace and undo", async ({
  page: p,
}) => {
  await startDoc(p);
  await p.getByLabel("文稿标题").fill("海");
  await write(p, "渡口的风，渡口的雨。");
  // Mark the persistent ProseMirror DOM node to verify zero unmount/remount flash on switch
  await p.evaluate(() => {
    (document.querySelector(".moji-editor") as HTMLElement & { __mojiKeep?: boolean }).__mojiKeep =
      true;
  });
  await p.keyboard.press("Control+Shift+n");
  await expect(p.getByLabel("章节标题")).toHaveValue("");
  await expect(p.locator(".chapterIndex")).toHaveText("02");
  await write(p, "下一站");
  await p.keyboard.press("Alt+ArrowUp");
  await expect(body(p)).toHaveText("渡口的风，渡口的雨。");
  // Verify the exact same editor DOM node stayed mounted across chapter switch
  expect(
    await p.evaluate(
      () =>
        (document.querySelector(".moji-editor") as HTMLElement & { __mojiKeep?: boolean }).__mojiKeep ===
        true,
    ),
  ).toBe(true);
  await p.keyboard.press("Control+f");
  await p.getByLabel("查找正文").fill("渡口");
  await expect(p.locator(".match")).toHaveCount(2);
  await p.getByLabel("替换为").fill("船头");
  await button(p, "全部替换").click();
  await expect(body(p)).toHaveText("船头的风，船头的雨。");
  await p.keyboard.press("Escape");
  await button(p, "文字格式").click();
  await button(p, "撤销 (Ctrl Z)").click();
  await expect(body(p)).toHaveText("渡口的风，渡口的雨。");
  await p.locator(".chapter").last().click();
  await write(p, "是终点。");
  await p.reload();

  await expect(body(p)).toHaveText("下一站是终点。");
});
test("single doc: focus mode, appearance, goal, activity log and recycle bin", async ({ page: p }) => {
  await startDoc(p);
  await p.getByLabel("文稿标题").fill("风景");
  await expect(p.locator(".chapters")).toHaveCount(0);
  await expect(p.locator(".right")).toHaveCount(0);
  await write(p, "桥下，流水。");
  await p.keyboard.press("F8");
  await expect(p.locator(".zen")).toBeVisible();
  await p.keyboard.press("Escape");
  await button(p, "排版与偏好").click();
  await button(p, "夜间").click();
  await p.getByLabel("每日字数目标").fill("500");
  await button(p, "完成").click();
  await expect(p.locator("html")).toHaveAttribute("data-theme", "dark");
  await p.keyboard.press("Control+n");
  await expect(p.locator(".daily")).toHaveAccessibleName("今日 4 / 500 字");
  await button(p, "统计记录").click();
  await expect(p.locator(".logrow")).toContainText("+4 字");
  await button(p, "关闭").click();
  const scenic = p.locator(".docItem").filter({ hasText: "风景" });
  await scenic.hover();
  await scenic.getByRole("button", { name: "添加星标" }).click();
  await button(p, "星标").click();
  await p.locator(".docItem .docRow").filter({ hasText: "风景" }).click({ button: "right" });
  await p.locator(".ctxMenu").getByRole("menuitem", { name: "移到回收站" }).click();
  await button(p, "移入回收站").click();
  await button(p, "回收站").click();
  await button(p, "恢复文稿").click();
  await button(p, "显示全部文稿").click();
  await p.locator(".openDoc").filter({ hasText: "风景" }).click();
  await expect(body(p)).toHaveText("桥下，流水。");
});
test("chapter search, drag and reversible deletion", async ({ page: p }) => {
  await multiChapter(p);
  await p.locator(".docRow").first().click({ button: "right" });
  await p.locator(".ctxMenu").getByRole("menuitem", { name: "搜索本稿章节" }).click();
  const first = p.locator(".entry").first();
  await expect(first).toContainText("雾起时");
  const grip = (await p.locator(".grip").first().boundingBox())!;
  await p.mouse.move(grip.x + 8, grip.y + 30);
  await p.mouse.down();
  await p.mouse.move(grip.x + 8, grip.y + 85, { steps: 14 });
  await p.mouse.up();
  await expect(first).toContainText("逆水的船");
  // Let the drag sensor release its click guard before a separate pointer action.
  await first.hover();
  await first.getByLabel("删除章节").click({ delay: 85 });
  await p.getByRole("dialog").getByRole("button", { name: "删除章节" }).click();
  await expect(p.locator(".entry")).toHaveCount(3);
  await button(p, "撤销").click();
  await expect(first).toContainText("逆水的船");
  await p.getByLabel("搜索章节和正文").fill("铜铃");
  await expect(p.locator(".entry")).toHaveCount(1);
  await first.locator(".chapter").click();
  await expect(p.locator(".hit")).toHaveText("铜铃");
});

test("version recovery preserves both originals and keeps editor mounted across project switch", async ({
  page: p,
}) => {
  await multiChapter(p);
  await more(p, "历史版本");
  await button(p, "保存当前快照").click();
  await expect(p.locator(".version").first()).toContainText("手动快照");
  await button(p, "关闭").click();
  await write(p, "后写的文字");
  await p.evaluate(() => {
    (document.querySelector(".moji-editor") as HTMLElement & { __mojiKeep?: boolean }).__mojiKeep =
      true;
  });
  await more(p, "历史版本");
  await p.locator(".version").first().getByRole("button").click();
  await expect(p.locator(".titleButton")).toContainText("（恢复）");
  await expect(body(p)).not.toContainText("后写的文字");
  // Verify zero unmount/remount flicker across project switch
  expect(
    await p.evaluate(
      () =>
        (document.querySelector(".moji-editor") as HTMLElement & { __mojiKeep?: boolean }).__mojiKeep ===
        true,
    ),
  ).toBe(true);
  await expect(p.locator(".docItem")).toHaveCount(2);
  // Original "雾渡来信" stays expanded after switching to the recovered copy with zero loading flash
  await expect(p.locator(".previewChapters .chapter")).toHaveCount(4);
  // Clicking the inactive original folder row collapses/expands without leaving the current draft
  const originalFolder = p.locator(".docItem:not(.selected) .openDoc");
  await originalFolder.click();
  await expect(p.locator(".previewChapters .chapter")).toHaveCount(0);
  await originalFolder.click();
  await expect(body(p)).not.toContainText("后写的文字");
  await p.locator(".previewChapters .chapter").first().click();
  await expect(body(p)).toContainText("后写的文字");
});
test("TXT import, split, Markdown export and reimport JSON", async ({ page: p }) => {
  const upload = (name: string, buffer: Buffer) =>
    p.locator("input[type=file]").setInputFiles({ name, mimeType: "text/plain", buffer });
  await upload("测试.txt", Buffer.from("第一章 风\n甲乙丙丁\n第二章 雨\n夜"));
  await button(p, "导入并打开").click();
  await expect(body(p)).toContainText("甲乙丙丁");
  await body(p).focus();
  await p.keyboard.press("Control+Home");
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("ArrowRight");
  await more(p, "在光标处分章");
  await expect(body(p)).toHaveText("丙丁");
  await expect(p.locator(".entry")).toHaveCount(3);
  async function download(kind: string) {
    await more(p, "导出文稿");
    await p.getByLabel("文件格式").selectOption(kind);
    const event = p.waitForEvent("download");
    await button(p, "导出").click();
    return await readFile(await (await event).path());
  }
  const md = (await download("md")).toString();
  expect(md).toContain("## 第二章 雨");
  const data = await download("json");

  await upload("备份.json", data);
  await button(p, "导入并打开").click();
  await expect(p.locator(".chapters .entry")).toHaveCount(3);
});
test("keyboard punctuation and narrow desktop panels", async ({ page: p }) => {
  await p.setViewportSize({ width: 680, height: 500 });
  await multiChapter(p);
  await expect(p.locator(".chapters")).toHaveCount(0);
  await button(p, "侧栏 (Ctrl \\)").click();
  await expect(p.locator(".chapters")).toBeVisible();
  await p.locator(".chapter").first().click();
  await p.keyboard.press("Control+End");
  await p.keyboard.insertText("「");
  await p.keyboard.insertText("明天见");
  await p.keyboard.insertText("」");
  await p.keyboard.insertText("。");
  await expect(body(p)).toContainText("「明天见」。");
  await expect(p.locator(".bar")).toBeInViewport();
});

test("empty library opens on Home, standalone docs default to timestamp, switch to 01/02/03, and delete cleanly back to Home", async ({
  page: p,
}) => {
  // Empty library lands on Home with zero fake ghost documents in sidebar
  await expect(p.locator(".homeCanvas")).toBeVisible();
  await expect(p.locator(".docItem")).toHaveCount(0);
  await expect(p.locator("body")).not.toContainText(/小说|随笔|山水/);
  expect(
    await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("moji:project:"))),
  ).toHaveLength(0);

  // Clicking New Document from Home creates a real persisted doc immediately (default timestamp)
  await startDoc(p);
  await expect(p.locator(".chapterTitle")).toHaveValue("");
  await expect(p.locator(".chapterIndex")).toHaveText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  await expect(p.locator(".docNo").first()).toHaveText(/^\d{2}-\d{2}$/);
  await write(p, "随手写下第一行");

  // Explicitly creating more standalone docs persists immediately
  await p.keyboard.press("Control+n");
  await expect(p.locator(".docItem")).toHaveCount(2);
  await p.keyboard.press("Control+n");
  await expect(p.locator(".docItem")).toHaveCount(3);

  // Switching standalone docs to 01/02/03 index mode updates all standalone rows + canvas and persists
  await p.locator(".docItem .docRow").nth(2).click({ button: "right" });
  await p.locator(".ctxMenu").getByRole("menuitem", { name: "01 / 02 序号标注" }).click();
  await expect(p.locator(".docNo")).toHaveText(["01", "02", "03"]);
  await expect(p.locator(".chapterIndex")).toHaveText("03");
  await p.reload();
  await expect(p.locator(".docNo")).toHaveText(["01", "02", "03"]);
  await expect(p.locator(".chapterIndex")).toHaveText("03");

  // Navigating to Home from sidebar shows Recent list
  await button(p, "主页").click();
  await expect(p.locator(".homeCanvas")).toBeVisible();
  await expect(p.locator(".homeRow")).toHaveCount(3);
  await p.locator(".homeRow").filter({ hasText: "随手写下第一行" }).click();
  await expect(body(p)).toHaveText("随手写下第一行");

  // Right-clicking even a newly created blank doc deletes it cleanly and compacts 01/02
  await p.locator(".docItem .docRow").nth(1).click({ button: "right" });
  await p.locator(".ctxMenu").getByRole("menuitem", { name: "移到回收站" }).click();
  await button(p, "移入回收站").click();
  await expect(p.locator(".docItem")).toHaveCount(2);
  await expect(p.locator(".docNo")).toHaveText(["01", "02"]);

  // Deleting all remaining docs cleanly returns to Home with zero ghost items
  for (let i = 0; i < 2; i++) {
    await p.locator(".docItem .docRow").first().click({ button: "right" });
    await p.locator(".ctxMenu").getByRole("menuitem", { name: "移到回收站" }).click();
    await button(p, "移入回收站").click();
  }
  await expect(p.locator(".docItem")).toHaveCount(0);
  await expect(p.locator(".homeCanvas")).toBeVisible();
  await expect(p.locator(".homeTrashLink")).toContainText("3");

  // Open Trash from Home, switch back to a new doc, toggle Focus mode twice:
  // 1) Focus button stays locked at exact same (x, y) coordinates (0.00px shift)
  // 2) Exiting Focus mode keeps sidebar on Documents (never jumps back into Trash)
  await p.locator(".homeTrashLink").click();
  await expect(p.locator(".sectionName")).toHaveText("回收站");
  await startDoc(p);
  await expect(p.locator(".sectionName")).toHaveText("文稿");
  const enterFocusBtn = button(p, "专注模式 (F8)");
  const beforeFocusBox = (await enterFocusBtn.boundingBox())!;
  await enterFocusBtn.click();
  const exitFocusBtn = button(p, "退出专注 (Esc)");
  const inFocusBox = (await exitFocusBtn.boundingBox())!;
  expect(Math.abs(inFocusBox.x - beforeFocusBox.x)).toBeLessThan(0.5);
  expect(Math.abs(inFocusBox.y - beforeFocusBox.y)).toBeLessThan(0.5);
  await exitFocusBtn.click();
  await expect(p.locator(".sectionName")).toHaveText("文稿");
});
test("split a single draft from the command palette without losing title", async ({ page: p }) => {
  await startDoc(p);
  await p.getByLabel("文稿标题").fill("太空电台");
  await write(p, "前文后文");
  await body(p).focus();
  await p.keyboard.press("Control+Home");
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("Control+k");
  await p.getByLabel("搜索命令").fill("分章");
  await p.keyboard.press("Enter");
  await expect(body(p)).toHaveText("后文");
  await expect(p.locator(".titleButton")).toContainText("太空电台");
  await p.keyboard.press("Control+k");
  await p.getByLabel("搜索命令").fill("1");
  await p.keyboard.press("Enter");
  await expect(body(p)).toHaveText("前文");
  await p.reload();
  await expect(p.locator(".chapter")).toHaveCount(2);
  await expect(body(p)).toHaveText("前文");
});
test("browses a folded manuscript, switches directly to a chapter and goes back across documents", async ({
  page: p,
}) => {
  await multiChapter(p);
  await button(p, "折叠 雾渡来信").click();
  await expect(p.locator(".chapter")).toHaveCount(0);
  await button(p, "展开 雾渡来信").click();
  await p.locator(".chapter").nth(1).click();
  await expect(p.locator(".chapterIndex")).toHaveText("02");
  await button(p, "后退").click();
  await expect(p.locator(".chapterIndex")).toHaveText("01");
  await button(p, "前进").click();
  await expect(p.locator(".chapterIndex")).toHaveText("02");
  await button(p, "新建文稿").click();
  await p.getByLabel("文稿标题").fill("时光");
  await write(p, "保存这段文字");
  // Previous multi-chapter project remains expanded without jarring auto-collapse
  await expect(p.locator(".previewChapters .chapter")).toHaveCount(4);
  await button(p, "折叠 雾渡来信").click();
  await expect(p.locator(".previewChapters .chapter")).toHaveCount(0);
  await button(p, "展开 雾渡来信").click();
  await expect(body(p)).toHaveText("保存这段文字");
  await p.locator(".previewChapters .chapter").nth(2).click();
  await expect(p.locator(".chapterIndex")).toHaveText("03");
  await button(p, "后退").click();
  await expect(body(p)).toHaveText("保存这段文字");
  await button(p, "前进").click();
  await expect(p.locator(".chapterIndex")).toHaveText("03");
});
test("typography and Chinese/English language switch cleanly and persist", async ({ page: p }) => {
  await startDoc(p);
  await write(p, "月球背面的雨声 03");
  await button(p, "排版与偏好").click();
  for (const [name, font] of [
    ["思源宋体", "Noto Serif SC"],
    ["思源黑体", "Noto Sans SC"],
    ["仿宋 · 系统", "FangSong"],
    ["等宽", "JetBrains Mono"],
    ["霞鹜文楷", "LXGW WenKai"],
  ]) {
    await button(p, name).click();
    await expect(body(p)).toHaveCSS("font-family", new RegExp(font));
  }
  // Switch UI to English inside Preferences
  await button(p, "English").click();
  await expect(p.locator("html")).toHaveAttribute("lang", "en");
  await expect(p.getByRole("dialog", { name: "Preferences" })).toBeVisible();
  await button(p, "Done").click();
  await expect(p.getByRole("button", { name: "Documents", exact: true })).toBeVisible();
  await expect(p.getByRole("textbox", { name: "Document body", exact: true })).toHaveText(
    "月球背面的雨声 03",
  );
  // Reload and verify English + LXGW WenKai persist
  await p.reload();
  await expect(p.locator("html")).toHaveAttribute("lang", "en");
  await expect(p.getByRole("textbox", { name: "Document body", exact: true })).toHaveCSS(
    "font-family",
    /LXGW WenKai/,
  );
  // Switch back to Chinese via Command Palette
  await button(p, "Search").click();
  await expect(p.getByLabel("Search commands")).toBeFocused();
  await p.getByLabel("Search commands").fill("中文");
  await p.keyboard.press("Enter");
  await expect(p.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(body(p)).toHaveText("月球背面的雨声 03");
});

test("auto-pairing handles middle caret, selection wrap, skip-over, paired backspace and IME pairs", async ({
  page: p,
}) => {
  await startDoc(p);
  await body(p).focus();
  // Default font is LXGW WenKai
  await expect(body(p)).toHaveCSS("font-family", /LXGW WenKai/);

  // Empty pair + paired backspace
  await p.keyboard.insertText("（");
  await expect(body(p)).toHaveText("（）");
  await p.keyboard.press("Backspace");
  await expect(body(p)).toHaveText("");

  // IME 2-char pair commit lands cursor in middle
  await p.keyboard.insertText("“”");
  await p.keyboard.insertText("晚安");
  await p.keyboard.insertText("”");
  await p.keyboard.insertText("。");
  await expect(body(p)).toHaveText("“晚安”。");

  // Wrap selection with 《》
  await p.keyboard.press("Control+End");
  await p.keyboard.insertText("白露渡");
  await p.keyboard.press("Shift+ArrowLeft");
  await p.keyboard.press("Shift+ArrowLeft");
  await p.keyboard.press("Shift+ArrowLeft");
  await p.keyboard.insertText("《");
  await expect(body(p)).toHaveText("“晚安”。《白露渡》");
});

test("same-project / reference inserts chapter link, jumps, and stays silent in single docs", async ({
  page: p,
}) => {
  // Single-chapter doc: typing / does not open slash menu
  await startDoc(p);
  await body(p).focus();
  await p.keyboard.insertText("/test");
  await expect(p.locator(".slashMenu")).toHaveCount(0);

  await multiChapter(p);
  // Timeline and right sidebar are absent
  await expect(p.locator("body")).not.toContainText("时间线");
  await expect(p.locator(".right")).toHaveCount(0);

  // Reference another chapter in the same project via / and click to jump
  await body(p).focus();
  await p.keyboard.press("Control+End");
  await p.keyboard.insertText("详见/逆水");
  await expect(p.locator(".slashMenu")).toBeVisible();
  await expect(p.locator(".slashMenu")).toContainText("逆水的船");
  await p.keyboard.press("Enter");
  await expect(p.locator(".inlineRef").first()).toContainText("逆水的船");
  await p.locator(".inlineRef").first().click();
  await expect(p.getByLabel("章节标题")).toHaveValue(/逆水的船/);

  // ASCII paths like 2026/12 do NOT trigger the slash menu
  await body(p).focus();
  await p.keyboard.press("Control+End");
  await p.keyboard.insertText("2026/12");
  await expect(p.locator(".slashMenu")).toHaveCount(0);

  // Warm paper theme switches cleanly
  await button(p, "排版与偏好").click();
  await button(p, "暖纸").click();
  await button(p, "完成").click();
  await expect(p.locator("html")).toHaveAttribute("data-theme", "warm");

  // Per-project timestamp header mode switches all chapters in the project & persists
  await expect(p.locator(".chapterIndex")).toHaveText("02");
  await p.locator(".chapterIndex").click();
  await expect(p.locator(".chapterIndex")).toHaveText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  await expect(p.locator(".treeChildren .chapterNo").first()).toHaveText(/^\d{2}-\d{2}$/);
  await p.reload();
  await expect(p.locator(".chapterIndex")).toHaveText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  await more(p, "顶部按序号标注");
  await expect(p.locator(".chapterIndex")).toHaveText("02");

  // Create a new project folder directly from sidebar with timestamp header mode
  await button(p, "新建项目").click();
  await p.getByLabel("项目名称").fill("日常记录");
  await button(p, "时间").click();
  await button(p, "创建").click();
  await expect(p.locator(".titleButton")).toContainText("日常记录");
  await expect(p.locator(".chapterIndex")).toHaveText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  await expect(p.locator(".docItem.folder")).toHaveCount(2);
});

test("neutral index/time defaults, complete right-click menus, and per-entry starring", async ({
  page: p,
}) => {
  // New project starts with empty title + 01 index eyebrow (no "第1章" / "第2章" default)
  await button(p, "新建项目").click();
  await p.getByLabel("项目名称").fill("手记");
  await button(p, "创建").click();
  await expect(p.getByLabel("章节标题")).toHaveValue("");
  await expect(p.locator(".chapterIndex")).toHaveText("01");
  await expect(p.locator(".treeChildren .entry").first()).toContainText("未命名");
  await write(p, "清晨的咖啡很香");
  await expect(p.locator(".treeChildren .entry").first()).toContainText("清晨的咖啡很香");

  // Right-click folder row -> add entry & toggle between index (01/02) and timestamp
  const folderRow = p.locator(".docItem.folder .docRow").first();
  await folderRow.click({ button: "right" });
  await expect(p.locator(".ctxMenu")).toBeVisible();
  await p.locator(".ctxMenu").getByRole("menuitem", { name: "新建一篇" }).click();
  await expect(p.getByLabel("章节标题")).toHaveValue("");
  await expect(p.locator(".chapterIndex")).toHaveText("02");
  await write(p, "午后阵雨");

  await folderRow.click({ button: "right" });
  await p.locator(".ctxMenu").getByRole("menuitem", { name: "创建时间标注" }).click();
  await expect(p.locator(".chapterIndex")).toHaveText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  await expect(p.locator(".treeChildren .chapterNo").first()).toHaveText(/^\d{2}-\d{2}$/);

  // Right-click editor eyebrow -> switch back to 01 / 02 index
  await p.locator(".chapterIndex").click({ button: "right" });
  await p.locator(".ctxMenu").getByRole("menuitem", { name: "01 / 02 序号标注" }).click();
  await expect(p.locator(".chapterIndex")).toHaveText("02");

  // Star an individual entry inside the project: star AND title stay locked at exact pixel coordinates
  // whether hovered or unhovered (0.00px shift, zero text re-truncation)
  const secondEntry = p.locator(".treeChildren .entry").nth(1);
  const titleIdleBox = (await secondEntry.locator("b").boundingBox())!;
  await secondEntry.hover();
  const titleHoverBox = (await secondEntry.locator("b").boundingBox())!;
  expect(Math.abs(titleHoverBox.x - titleIdleBox.x)).toBeLessThan(0.5);
  expect(Math.abs(titleHoverBox.width - titleIdleBox.width)).toBeLessThan(0.5);
  const starBtn = secondEntry.getByRole("button", { name: "添加星标" });
  await starBtn.click();
  const unstarBtn = secondEntry.getByRole("button", { name: "取消星标" });
  await expect(unstarBtn).toHaveClass(/starredBtn/);
  const hoveredStarBox = (await unstarBtn.boundingBox())!;
  await p.mouse.move(700, 400);
  const idleStarBox = (await unstarBtn.boundingBox())!;
  expect(Math.abs(hoveredStarBox.x - idleStarBox.x)).toBeLessThan(0.5);
  expect(Math.abs(hoveredStarBox.y - idleStarBox.y)).toBeLessThan(0.5);

  // Hovering a folder row keeps its title and count completely stationary (0.00px shift, count stays visible)
  const countIdleBox = (await folderRow.locator(".folderCount").boundingBox())!;
  await folderRow.hover();
  await expect(folderRow.locator(".folderCount")).toBeVisible();
  const countHoverBox = (await folderRow.locator(".folderCount").boundingBox())!;
  expect(Math.abs(countHoverBox.x - countIdleBox.x)).toBeLessThan(0.5);
  expect(Math.abs(countHoverBox.y - countIdleBox.y)).toBeLessThan(0.5);

  // Starred filter shows the starred individual entry directly
  await button(p, "星标").click();
  await expect(p.locator(".treeChildren .entry")).toHaveCount(1);
  await expect(p.locator(".treeChildren .entry").first()).toContainText("午后阵雨");
  await button(p, "显示全部文稿").click();

  // Right-click individual entry -> delete -> confirm -> undo restores it
  await secondEntry.click({ button: "right" });
  await p.locator(".ctxMenu").getByRole("menuitem", { name: "删除" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "删除章节" }).click();
  await expect(p.locator(".treeChildren .entry")).toHaveCount(1);
  await button(p, "撤销").click();
  await expect(p.locator(".treeChildren .entry")).toHaveCount(2);

  // Right-click editor body -> format strip + Cut/Copy/Paste/Select All + viewport clamping
  await body(p).focus();
  await p.keyboard.press("Control+a");
  await body(p).click({ button: "right" });
  const ctx = p.locator(".ctxMenu");
  await expect(ctx).toBeVisible();
  await expect(ctx.locator(".ctxStrip button")).toHaveCount(5);
  await ctx.getByRole("button", { name: "加粗" }).click();
  await expect(body(p).locator("strong")).toHaveText("午后阵雨");

  // Right-click near bottom-right of canvas -> context menu stays fully within viewport
  const vp = p.viewportSize()!;
  await p.mouse.click(vp.width - 10, vp.height - 60, { button: "right" });
  await expect(ctx).toBeVisible();
  const box = (await ctx.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
  await p.keyboard.press("Escape");
  await expect(ctx).toHaveCount(0);

  // Right-click folder -> Move to Trash -> right-click in Trash -> Restore
  await folderRow.click({ button: "right" });
  await p.locator(".ctxMenu").getByRole("menuitem", { name: "移到回收站" }).click();
  await button(p, "移入回收站").click();
  await button(p, "回收站").click();
  const trashedRow = p.locator(".docItem .docRow").filter({ hasText: "手记" });
  await trashedRow.click({ button: "right" });
  await p.locator(".ctxMenu").getByRole("menuitem", { name: "恢复文稿" }).click();
  await button(p, "显示全部文稿").click();
  await expect(p.locator(".docItem.folder")).toHaveCount(1);
});

test("sidebar resizes smoothly by drag, clamps, persists across reload, resets on double-click, and collapses cleanly", async ({
  page: p,
}) => {
  await startDoc(p);
  const frame = p.locator(".navFrame");
  const handle = p.locator(".sideResizer");
  await expect(frame).toBeVisible();
  await expect(handle).toBeVisible();
  const initialBox = (await frame.boundingBox())!;
  expect(Math.round(initialBox.width)).toBe(256);

  // Drag right by +90px -> ~346px
  const hBox = (await handle.boundingBox())!;
  const startX = hBox.x + hBox.width / 2;
  const startY = hBox.y + 220;
  await p.mouse.move(startX, startY);
  await p.mouse.down();
  await p.mouse.move(startX + 90, startY, { steps: 10 });
  await p.mouse.up();
  await expect
    .poll(async () => Math.round((await frame.boundingBox())!.width))
    .toBe(346);

  // Persists across reload
  await p.reload();
  await expect(frame).toBeVisible();
  await expect
    .poll(async () => Math.round((await frame.boundingBox())!.width))
    .toBe(346);

  // Clamp upper bound (drag way past 440px -> clamps at 440px)
  const hBox2 = (await handle.boundingBox())!;
  await p.mouse.move(hBox2.x + hBox2.width / 2, startY);
  await p.mouse.down();
  await p.mouse.move(hBox2.x + 300, startY, { steps: 10 });
  await p.mouse.up();
  await expect
    .poll(async () => Math.round((await frame.boundingBox())!.width))
    .toBe(440);

  // Clamp lower bound (drag way below 200px -> clamps at 200px)
  const hBox3 = (await handle.boundingBox())!;
  await p.mouse.move(hBox3.x + hBox3.width / 2, startY);
  await p.mouse.down();
  await p.mouse.move(40, startY, { steps: 10 });
  await p.mouse.up();
  await expect
    .poll(async () => Math.round((await frame.boundingBox())!.width))
    .toBe(200);

  // Double-click resizer resets smoothly to 256px
  await handle.dblclick();
  await expect
    .poll(async () => Math.round((await frame.boundingBox())!.width))
    .toBe(256);

  // Ctrl+\ collapses sidebar smoothly to 0px and restores to 256px
  await p.keyboard.press("Control+\\");
  await expect(handle).toHaveCount(0);
  await expect
    .poll(async () => Math.round((await frame.boundingBox())!.width))
    .toBe(0);
  await p.keyboard.press("Control+\\");
  await expect(handle).toBeVisible();
  await expect
    .poll(async () => Math.round((await frame.boundingBox())!.width))
    .toBe(256);
});

test("deleting the only entry keeps the project empty (undoable & persisted), and fullscreen toggle/setting exist", async ({
  page: p,
}) => {
  await button(p, "新建项目").click();
  await p.getByLabel("项目名称").fill("漫长的江河");
  await button(p, "创建").click();
  await p.getByLabel("章节标题").fill("24岁的生日");

  // Right-click the sole entry inside the project: Delete removes the entry while keeping the project folder (0)
  await p.locator(".treeChildren .entry").first().click({ button: "right" });
  const delItem = p.locator(".ctxMenu").getByRole("menuitem", { name: "删除" });
  await expect(delItem).toBeEnabled();
  await delItem.click();
  await expect(p.getByRole("dialog")).toContainText("24岁的生日");
  await p.getByRole("dialog").getByRole("button", { name: "删除章节" }).click();

  // Project folder remains with 0 entries and calm empty-project canvas
  await expect(p.locator(".docItem.folder")).toHaveCount(1);
  await expect(p.locator(".docItem.folder .folderCount")).toHaveText("0");
  await expect(p.locator(".treeEmpty")).toHaveText("暂无文稿");
  await expect(p.locator(".emptyProject")).toContainText("漫长的江河");

  // Undo restores the deleted sole entry right back into the project
  await button(p, "撤销").click();
  await expect(p.getByLabel("章节标题")).toHaveValue("24岁的生日");
  await expect(p.locator(".docItem.folder .folderCount")).toHaveText("1");

  // Delete again, persist across reload, then create a fresh entry from the empty-project canvas
  await p.locator(".treeChildren .entry").first().click({ button: "right" });
  await p.locator(".ctxMenu").getByRole("menuitem", { name: "删除" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "删除章节" }).click();
  await expect(p.locator(".emptyProject")).toBeVisible();
  await p.reload();
  await expect(p.locator(".emptyProject")).toContainText("漫长的江河");
  await p.locator(".emptyProject").getByRole("button", { name: "新建一篇" }).click();
  await expect(p.locator(".chapterIndex")).toHaveText("01");

  // Preferences exposes "专注模式自动全屏" (off by default) and Command Palette lists "进入全屏"
  await button(p, "排版与偏好").click();
  const zenFs = p.getByLabel("专注模式自动全屏");
  await expect(zenFs).not.toBeChecked();
  await zenFs.click();
  await expect(zenFs).toBeChecked();
  await button(p, "完成").click();
  await p.keyboard.press("Control+k");
  await p.getByLabel("搜索命令").fill("全屏");
  await expect(p.locator(".commandResults")).toContainText("进入全屏");
  await p.keyboard.press("Escape");
});

test("reopening any document or chapter restores the exact last viewed or edited position", async ({
  page: p,
}) => {
  const longText = (prefix: string) =>
    Array.from({ length: 55 }, (_, i) => `${prefix}第${i + 1}段：海风吹过灯塔与旧码头，远处汽笛低鸣。`).join(
      "\n",
    );
  const upload = (name: string, text: string) =>
    p.locator("#importFile").setInputFiles({
      name,
      mimeType: "text/plain",
      buffer: Buffer.from(text),
    });

  // Import a long 2-chapter project
  await upload("远航.txt", `第一章 启程\n${longText("一·")}\n第二章 归港\n${longText("二·")}`);
  await button(p, "导入并打开").click();
  await expect(body(p)).toContainText("一·第55段");

  // Wait 2 frames for initial restore guard to clear, then scroll Ch 1 purely for reading (no click/edit)
  await p.waitForTimeout(120);
  const ch1Target = await p.evaluate(() => {
    const box = document.querySelector<HTMLElement>(".paperScroll")!;
    const target = Math.min(720, Math.floor((box.scrollHeight - box.clientHeight) * 0.55));
    box.scrollTop = target;
    return target;
  });
  expect(ch1Target).toBeGreaterThan(250);
  await p.waitForTimeout(120);

  // Switch to Ch 2, scroll near the bottom, click & edit a word there
  await p.locator(".treeChildren .chapter").nth(1).click();
  await expect(body(p)).toContainText("二·第55段");
  await p.waitForTimeout(120);
  await body(p).focus();
  await p.keyboard.press("Control+End");
  await p.keyboard.insertText("尾声。");
  await p.waitForTimeout(120);
  const ch2Scroll = await p.evaluate(() => Math.round(document.querySelector(".paperScroll")!.scrollTop));
  expect(ch2Scroll).toBeGreaterThan(300);

  // Switch back to Ch 1 -> exact read-only scroll position is restored (not reset to 0)
  await p.locator(".treeChildren .chapter").nth(0).click();
  await expect(body(p)).toContainText("一·第1段");
  await expect
    .poll(async () => Math.round(await p.evaluate(() => document.querySelector(".paperScroll")!.scrollTop)))
    .toBeGreaterThanOrEqual(ch1Target - 8);
  await expect
    .poll(async () => Math.round(await p.evaluate(() => document.querySelector(".paperScroll")!.scrollTop)))
    .toBeLessThanOrEqual(ch1Target + 8);

  // Create another doc, then return via Home -> restores Ch 1 at its exact read position
  await p.keyboard.press("Control+n");
  await write(p, "临时便签");
  await button(p, "主页").click();
  await p.locator(".homeRow").filter({ hasText: "远航" }).click();
  await expect(body(p)).toContainText("一·第1段");
  await expect
    .poll(async () => Math.round(await p.evaluate(() => document.querySelector(".paperScroll")!.scrollTop)))
    .toBeGreaterThanOrEqual(ch1Target - 8);

  // Reload the app while purely viewing Ch 1 -> persists & restores exact scroll without editing
  await p.waitForTimeout(700);
  await p.reload();
  await expect(body(p)).toContainText("一·第1段");
  await expect
    .poll(async () => Math.round(await p.evaluate(() => document.querySelector(".paperScroll")!.scrollTop)))
    .toBeGreaterThanOrEqual(ch1Target - 8);

  // Switch to Ch 2 after reload -> Ch 2's own bottom edit scroll position also persisted across reload
  await p.locator(".treeChildren .chapter").nth(1).click();
  await expect(body(p)).toContainText("尾声。");
  await expect
    .poll(async () => Math.round(await p.evaluate(() => document.querySelector(".paperScroll")!.scrollTop)))
    .toBeGreaterThanOrEqual(ch2Scroll - 24);
});
