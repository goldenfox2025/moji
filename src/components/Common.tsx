import { useEffect, useState, useRef, type ReactNode, type ButtonHTMLAttributes } from "react";
import { X, Check, Sun, BookOpen, Moon, Laptop, Minus, Plus } from "lucide-react";
import { useStudio } from "../store";
import { fontLabels, resolveLang, setActiveLang, t, type Lang } from "../utils/i18n";
import type { LabelMode } from "../types";

export function Icon({
  label,
  children,
  ...props
}: { label: string; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={"icon " + (props.className || "")}
      title={label}
      aria-label={label}
    >
      {children}
    </button>
  );
}
export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const error = useStudio((s) => s.error);
  const tr = t();
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    d.querySelector<HTMLElement>("[data-initial]")?.focus();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={wide ? "wide" : ""}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="modal">
        <header>
          <h2>{title}</h2>
          <Icon label={tr.close} onClick={close}>
            <X />
          </Icon>
        </header>
        {error && <p role="alert">{error}</p>}
        {children}
      </div>
    </dialog>
  );
}
export function usePref<T>(k: string, init: T): [T, (v: T) => void] {
  const [val, set] = useState<T>(() => {
    try {
      return JSON.parse(localStorage.getItem("moji:" + k) ?? "null") ?? init;
    } catch {
      return init;
    }
  });
  return [
    val,
    (v) => {
      set(v);
      try {
        localStorage.setItem("moji:" + k, JSON.stringify(v));
      } catch {
        useStudio.getState().notify(t().prefSaveFailed);
      }
    },
  ];
}
export const fonts = [
  '"Georgia","Noto Serif SC","Songti SC",serif',
  '"Segoe UI Variable Text","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif',
  '"LXGW WenKai","KaiTi","STKaiti",serif',
  '"STFangsong","FangSong","Noto Serif SC",serif',
  '"JetBrains Mono","LXGW WenKai Mono","Cascadia Mono",monospace',
];
export const defaults = {
  lang: "zh" as Lang,
  theme: "dark",
  font: 2,
  size: 19,
  line: 1.9,
  width: 700,
  indent: false,
  goal: 2000,
  numbered: false,
  autoPair: true,
  focusBlock: false,
  typewriter: false,
  zenFullscreen: false,
  standaloneLabelMode: "time" as LabelMode,
};
export type Pref = typeof defaults;
export function resolvePref(raw: Partial<Pref>): Pref {
  const resolved: Pref = {
    ...defaults,
    ...raw,
    lang: resolveLang(raw?.lang),
    standaloneLabelMode: raw?.standaloneLabelMode === "index" ? "index" : "time",
  };
  setActiveLang(resolved.lang);
  return resolved;
}
export type SettingsProps = { p: Pref; set: (v: Pref) => void; close: () => void };

function FontList({ p, set }: Pick<SettingsProps, "p" | "set">) {
  const tr = t(p.lang);
  const names = fontLabels[p.lang];
  return (
    <div className="fontList" role="group" aria-label={tr.bodyFontGroup}>
      {names.map((name, i) => (
        <button
          key={i}
          type="button"
          aria-pressed={p.font === i}
          aria-label={name}
          onClick={() => set({ ...p, font: i })}
          title={i === 4 ? tr.monoTooltip : name}
        >
          <span>{name}</span>
          <span style={{ fontFamily: fonts[i] }}>{tr.fontSampleShort}</span>
          {p.font === i && <Check />}
        </button>
      ))}
    </div>
  );
}

export function Settings({ p, set, close }: SettingsProps) {
  const tr = t(p.lang);
  const [value, setVal] = useState(String(p.goal));
  const field = (
    key: "size" | "line" | "width",
    title: string,
    min: number,
    max: number,
    step: number,
    unit: string,
  ) => (
    <div className="opt">
      <span>{title}</span>
      <div className="stepper">
        <Icon
          label={tr.decrease(title)}
          disabled={p[key] <= min}
          onClick={() => set({ ...p, [key]: Number((p[key] - step).toFixed(1)) })}
        >
          <Minus />
        </Icon>
        <span>
          {p[key]}
          {unit}
        </span>
        <Icon
          label={tr.increase(title)}
          disabled={p[key] >= max}
          onClick={() => set({ ...p, [key]: Number((p[key] + step).toFixed(1)) })}
        >
          <Plus />
        </Icon>
      </div>
    </div>
  );
  return (
    <Modal title={tr.preferences} close={close} wide>
      <div className="prefs">
        <div className="prefTop">
          <div className="seg themes">
            {(
              [
                ["light", tr.themeLight, Sun],
                ["warm", tr.themeWarm, BookOpen],
                ["dark", tr.themeDark, Moon],
                ["system", tr.themeSystem, Laptop],
              ] as const
            ).map(([id, text, I]) => (
              <button
                type="button"
                key={id}
                className={p.theme === id ? "selected" : ""}
                onClick={() => set({ ...p, theme: id })}
              >
                <I />
                {text}
              </button>
            ))}
          </div>
          <div className="seg langSeg" role="group" aria-label={tr.languageLabel}>
            {(
              [
                ["zh", "中文"],
                ["en", "English"],
              ] as const
            ).map(([code, label]) => (
              <button
                type="button"
                key={code}
                className={p.lang === code ? "selected" : ""}
                onClick={() => set({ ...p, lang: code })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div
          className="sample"
          style={{
            fontFamily: fonts[p.font],
            fontSize: p.size,
            lineHeight: p.line,
            textIndent: p.indent ? "2em" : 0,
          }}
        >
          {tr.fontSampleFull}
        </div>
        <section>
          <FontList p={p} set={set} />
          <div className="prefGroup">
            <label className="opt">
              {tr.autoPair}
              <input
                type="checkbox"
                className="switch"
                checked={p.autoPair}
                onChange={() => set({ ...p, autoPair: !p.autoPair })}
              />
            </label>
            <label className="opt">
              {tr.focusBlock}
              <input
                type="checkbox"
                className="switch"
                checked={p.focusBlock}
                onChange={() => set({ ...p, focusBlock: !p.focusBlock })}
              />
            </label>
            <label className="opt">
              {tr.typewriter}
              <input
                type="checkbox"
                className="switch"
                checked={p.typewriter}
                onChange={() => set({ ...p, typewriter: !p.typewriter })}
              />
            </label>
            <label className="opt">
              {tr.zenFullscreen}
              <input
                type="checkbox"
                className="switch"
                checked={p.zenFullscreen}
                onChange={() => set({ ...p, zenFullscreen: !p.zenFullscreen })}
              />
            </label>
          </div>
        </section>
        <section>
          {field("size", tr.fontSize, 14, 30, 1, tr.unitPx)}
          {field("line", tr.lineHeight, 1.4, 2.8, 0.1, tr.unitLine)}
          {field("width", tr.lineWidth, 500, 1000, 50, tr.unitPx)}
          <label className="opt">
            {tr.indent}
            <input
              type="checkbox"
              className="switch"
              checked={p.indent}
              onChange={() => set({ ...p, indent: !p.indent })}
            />
          </label>
          <label className="opt">
            {tr.numbered}
            <input
              type="checkbox"
              className="switch"
              checked={p.numbered}
              onChange={() => set({ ...p, numbered: !p.numbered })}
            />
          </label>
          <label className="opt">
            {tr.dailyGoal}
            <input
              type="number"
              min="1"
              max="1000000"
              value={value}
              onChange={(e) => {
                const v = e.target.value;
                setVal(v);
                if (Number(v) >= 1 && Number(v) <= 1e6) set({ ...p, goal: Math.round(Number(v)) });
              }}
              onBlur={() => setVal(String(p.goal))}
            />
          </label>
        </section>
      </div>
      <footer>
        <button
          type="button"
          className="plain"
          onClick={() => {
            set({ ...defaults, lang: p.lang });
            setVal(String(defaults.goal));
          }}
        >
          {tr.resetDefault}
        </button>
        <button type="button" className="primary" onClick={close}>
          <Check />
          {tr.done}
        </button>
      </footer>
    </Modal>
  );
}
export function useHotkey(action: (e: KeyboardEvent) => void) {
  const fn = useRef(action);
  fn.current = action;
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (e.isComposing || e.keyCode === 229 || document.querySelector("dialog[open]")) return;
      fn.current(e);
    }
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);
}
