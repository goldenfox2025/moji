import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ClipboardPaste, Copy, Scissors, TextSelect } from "lucide-react";
import { create } from "zustand";
import { modKey, t, type Lang } from "../utils/i18n";
import { useStudio } from "../store";

export type ContextStripItem = {
  label: string;
  icon: ReactNode;
  active?: boolean;
  disabled?: boolean;
  run: () => void;
};

export type ContextItem =
  | { type: "sep" }
  | { type: "strip"; items: ContextStripItem[] }
  | {
      type?: "item";
      label: string;
      keys?: string;
      icon?: ReactNode;
      danger?: boolean;
      active?: boolean;
      checked?: boolean;
      starred?: boolean;
      disabled?: boolean;
      run: () => void;
    };

type MenuEvent = {
  preventDefault: () => void;
  stopPropagation: () => void;
  clientX: number;
  clientY: number;
  target?: EventTarget | null;
};

type MenuState = {
  menu: { x: number; y: number; items: ContextItem[]; container: HTMLElement | null } | null;
  open: (x: number, y: number, items: ContextItem[], container: HTMLElement | null) => void;
  close: () => void;
};

const useContextMenuStore = create<MenuState>((set) => ({
  menu: null,
  open: (x, y, items, container) => set({ menu: items.length ? { x, y, items, container } : null }),
  close: () => set({ menu: null }),
}));

export function openContextMenu(e: MenuEvent, items: ContextItem[]) {
  e.preventDefault();
  e.stopPropagation();
  const cleaned: ContextItem[] = [];
  for (const item of items) {
    if (item.type === "sep") {
      if (cleaned.length && cleaned[cleaned.length - 1].type !== "sep") cleaned.push(item);
    } else {
      cleaned.push(item);
    }
  }
  while (cleaned.length && cleaned[cleaned.length - 1].type === "sep") cleaned.pop();
  const container =
    e.target instanceof Element ? e.target.closest<HTMLDialogElement>("dialog[open]") : null;
  useContextMenuStore.getState().open(e.clientX, e.clientY, cleaned, container);
}

export function closeContextMenu() {
  useContextMenuStore.getState().close();
}

const TEXT_INPUT_TYPES = new Set(["", "text", "search", "url", "email", "tel", "password", "number"]);

function isTextEditable(el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has((el.type || "").toLowerCase());
  return false;
}

function replaceInputSelection(el: HTMLInputElement | HTMLTextAreaElement, replacement: string) {
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const next = el.value.slice(0, start) + replacement + el.value.slice(end);
  const proto =
    el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(el, next);
  else el.value = next;
  const caret = start + replacement.length;
  el.focus();
  try {
    el.setSelectionRange(caret, caret);
  } catch {
    /* Input types like number do not support setSelectionRange */
  }
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

export async function writeClipboardText(text: string): Promise<boolean> {
  if (!text) return false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* Fall back to execCommand below */
    }
  }
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  }
}

export function openInputContextMenu(
  e: MenuEvent,
  el: HTMLInputElement | HTMLTextAreaElement,
  lang: Lang,
) {
  const tr = t(lang);
  const start = el.selectionStart ?? 0;
  const end = el.selectionEnd ?? 0;
  const hasSelection = end > start;
  const selectedText = hasSelection ? el.value.slice(start, end) : "";
  const readOnly = el.readOnly || el.disabled;

  openContextMenu(e, [
    {
      label: tr.cut,
      keys: `${modKey} X`,
      icon: <Scissors />,
      disabled: !hasSelection || readOnly,
      run: () => {
        if (!hasSelection || readOnly) return;
        void writeClipboardText(selectedText);
        replaceInputSelection(el, "");
      },
    },
    {
      label: tr.copy,
      keys: `${modKey} C`,
      icon: <Copy />,
      disabled: !hasSelection,
      run: () => {
        if (!hasSelection) return;
        void writeClipboardText(selectedText);
      },
    },
    {
      label: tr.paste,
      keys: `${modKey} V`,
      icon: <ClipboardPaste />,
      disabled: readOnly,
      run: () => {
        if (readOnly) return;
        el.focus();
        if (navigator.clipboard?.readText) {
          void navigator.clipboard
            .readText()
            .then((text) => {
              if (text) replaceInputSelection(el, text);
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
    { type: "sep" },
    {
      label: tr.selectAll,
      keys: `${modKey} A`,
      icon: <TextSelect />,
      disabled: !el.value.length,
      run: () => {
        el.focus();
        el.select();
      },
    },
  ]);
}

export function ContextMenuHost({ lang }: { lang: Lang }) {
  const menu = useContextMenuStore((s) => s.menu);
  const close = useContextMenuStore((s) => s.close);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // Global contextmenu fallback: provide native-feeling Edit menu for any text input,
  // and suppress WebView2's raw browser menu everywhere else in the app.
  useEffect(() => {
    const onGlobalContextMenu = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      if (isTextEditable(e.target)) {
        openInputContextMenu(e, e.target, lang);
        return;
      }
      e.preventDefault();
      close();
    };
    window.addEventListener("contextmenu", onGlobalContextMenu);
    return () => window.removeEventListener("contextmenu", onGlobalContextMenu);
  }, [lang, close]);

  useLayoutEffect(() => {
    if (!menu) {
      setPos(null);
      return;
    }
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const maxLeft = Math.max(pad, window.innerWidth - rect.width - pad);
    const left =
      menu.x + rect.width > window.innerWidth - pad
        ? Math.max(pad, Math.min(maxLeft, menu.x - rect.width))
        : Math.max(pad, Math.min(maxLeft, menu.x));
    const top =
      menu.y + rect.height > window.innerHeight - pad
        ? Math.max(pad, window.innerHeight - rect.height - pad)
        : Math.max(pad, menu.y);
    setPos({ left, top });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const buttons = Array.from(
          ref.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)') ?? [],
        );
        if (!buttons.length) return;
        e.preventDefault();
        const cur = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next =
          cur < 0
            ? e.key === "ArrowUp"
              ? buttons.length - 1
              : 0
            : (cur + (e.key === "ArrowUp" ? -1 : 1) + buttons.length) % buttons.length;
        buttons[next].focus();
      }
    };
    const onDismiss = () => close();
    const onScroll = (e: Event) => {
      if (ref.current?.contains(e.target as Node)) return;
      const el = e.target;
      if (el instanceof Element) {
        const { overflowY, overflowX } = getComputedStyle(el);
        if (!/(auto|scroll|overlay)/.test(overflowY + " " + overflowX)) return;
      }
      close();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onDismiss);
    window.addEventListener("blur", onDismiss);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", onDismiss);
      window.removeEventListener("blur", onDismiss);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [menu, close]);

  if (!menu) return null;

  const target = menu.container && menu.container.isConnected ? menu.container : document.body;

  return createPortal(
    <div
      ref={ref}
      className="ctxMenu"
      role="menu"
      style={{
        left: pos ? pos.left : menu.x,
        top: pos ? pos.top : menu.y,
        visibility: pos ? "visible" : "hidden",
      }}
      onContextMenu={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
    >
      {menu.items.map((item, idx) => {
        if (item.type === "sep") return <hr key={"sep-" + idx} />;
        if (item.type === "strip")
          return (
            <div className="ctxStrip" key={"strip-" + idx}>
              {item.items.map((btn, i) => (
                <button
                  key={i}
                  type="button"
                  className={"icon" + (btn.active ? " active" : "")}
                  title={btn.label}
                  aria-label={btn.label}
                  aria-pressed={btn.active}
                  disabled={btn.disabled}
                  onClick={() => {
                    close();
                    btn.run();
                  }}
                >
                  {btn.icon}
                </button>
              ))}
            </div>
          );
        return (
          <button
            key={item.label + idx}
            type="button"
            role="menuitem"
            className={
              (item.danger ? "dangerItem" : "") +
              (item.active ? " active" : "") +
              (item.checked ? " checked" : "") +
              (item.starred ? " starredItem" : "")
            }
            disabled={item.disabled}
            onClick={() => {
              close();
              item.run();
            }}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.checked && <Check className="ctxCheck" />}
            {!item.checked && item.keys && <kbd>{item.keys}</kbd>}
          </button>
        );
      })}
    </div>,
    target,
  );
}
