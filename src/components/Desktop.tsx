import { useEffect, useState } from "react";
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
export function WindowControls({ lang }: { lang?: Lang }) {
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
  return (
    <div className="windowButtons">
      <Icon label={tr.minimizeWin} onClick={() => void app.minimize()}>
        <Minus />
      </Icon>
      <Icon label={maximized ? tr.restoreWin : tr.maximizeWin} onClick={() => void app.toggleMaximize()}>
        {maximized ? <Copy className="restore" /> : <Square />}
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
