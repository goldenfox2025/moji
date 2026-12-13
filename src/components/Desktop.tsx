import { useCallback, useEffect, useState } from "react";
import { Minus, Square, Copy, X } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useStudio } from "../store";
import { t, type Lang } from "../utils/i18n";
import { Icon } from "./Common";

// Keep native macOS/Linux window decorations; Windows decorations are removed in Rust setup before show.
export function useCustomFrame() {
  return isTauri() && navigator.userAgent.includes("Windows");
}
// On macOS, tauri.conf.json uses TitleBarStyle::Overlay + hiddenTitle so traffic lights blend into the top bar.
export function useMacOverlay() {
  return isTauri() && /Mac|Darwin/i.test(navigator.platform || navigator.userAgent);
}
export function useFullscreen() {
  const [fullscreen, setState] = useState(false);
  useEffect(() => {
    if (isTauri()) {
      const win = getCurrentWindow();
      const sync = () => {
        void win
          .isFullscreen()
          .then(setState)
          .catch(() => {});
      };
      sync();
      const off = win.onResized(sync);
      return () => {
        void off.then((remove) => remove());
      };
    }
    const sync = () => setState(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const setFullscreen = useCallback(async (next: boolean) => {
    if (isTauri()) {
      try {
        await getCurrentWindow().setFullscreen(next);
        setState(next);
      } catch {
        /* ignore unsupported platforms */
      }
      return;
    }
    try {
      if (next && !document.fullscreenElement) await document.documentElement.requestFullscreen();
      else if (!next && document.fullscreenElement) await document.exitFullscreen();
    } catch {
      /* ignore browser fullscreen rejection */
    }
  }, []);
  const toggleFullscreen = useCallback(() => {
    void setFullscreen(!fullscreen);
  }, [fullscreen, setFullscreen]);
  return { fullscreen, setFullscreen, toggleFullscreen };
}
export function WindowControls({ lang, fullscreen = false }: { lang?: Lang; fullscreen?: boolean }) {
  const [maximized, setMax] = useState(false);
  const tr = t(lang);
  const app = getCurrentWindow();
  useEffect(() => {
    const sync = () => {
      void app.isMaximized().then(setMax);
    };
    sync();
    const off = app.onResized(sync);
    return () => {
      void off.then((remove) => remove());
    };
  }, []);
  const expanded = maximized || fullscreen;
  return (
    <div className="windowButtons">
      <Icon label={tr.minimizeWin} onClick={() => void app.minimize()}>
        <Minus />
      </Icon>
      <Icon
        label={expanded ? tr.restoreWin : tr.maximizeWin}
        onClick={() => void (fullscreen ? app.setFullscreen(false) : app.toggleMaximize())}
      >
        {expanded ? <Copy className="restore" /> : <Square />}
      </Icon>
      <Icon className="windowClose" label={tr.closeWin} onClick={() => void app.close()}>
        <X />
      </Icon>
    </div>
  );
}

type Visit = { doc: string; chapter: string };
type Trail = { items: Visit[]; at: number };
export function useVisits() {
  const id = useStudio((s) => s.file?.project.id);
  const chapter = useStudio((s) => s.active);
  const projects = useStudio((s) => s.library.projects);
  const [trail, setTrail] = useState<Trail>({ items: [], at: -1 });
  const { items, at } = trail;
  useEffect(() => {
    if (!id || !chapter) return;
    setTrail((prev) => {
      const current = prev.items[prev.at];
      if (current?.doc === id && current.chapter === chapter) return prev;
      const entries = [...prev.items.slice(0, prev.at + 1), { doc: id, chapter }].slice(-100);
      return { items: entries, at: entries.length - 1 };
    });
  }, [id, chapter]);
  function target(dir: number) {
    for (let i = at + dir; i >= 0 && i < items.length; i += dir) {
      const v = items[i];
      if (v.doc === id) {
        if (v.chapter !== chapter && useStudio.getState().file?.chapters.some((c) => c.id === v.chapter))
          return i;
      } else if (projects.some((p) => p.id === v.doc && !p.deletedAt)) return i;
    }
    return -1;
  }
  function jump(index: number) {
    if (index < 0 || useStudio.getState().busy) return;
    const v = items[index];
    if (v.doc === id) {
      setTrail({ items, at: index });
      useStudio.getState().select(v.chapter);
    } else
      void useStudio
        .getState()
        .open(v.doc, v.chapter)
        .then(() => {
          const state = useStudio.getState();
          if (state.file?.project.id === v.doc && state.active === v.chapter)
            setTrail({ items, at: index });
        });
  }
  return { back: target(-1), next: target(1), jump };
}
