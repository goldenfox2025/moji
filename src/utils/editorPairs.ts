import { Plugin, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

export const AUTO_PAIR_MAP: Record<string, string> = {
  "「": "」",
  "『": "』",
  "（": "）",
  "【": "】",
  "《": "》",
  "“": "”",
  "‘": "’",
  "(": ")",
  "[": "]",
  "{": "}",
  '"': '"',
  "'": "'",
};

const CLOSE_TO_OPEN_QUOTES: Record<string, string> = {
  "”": "“",
  "’": "‘",
};

const CLOSING_CHARS = new Set(Object.values(AUTO_PAIR_MAP));

export function normalizeAutoPairOpen(text: string): string {
  return CLOSE_TO_OPEN_QUOTES[text] ?? text;
}

export function isBalancedQuoteBefore(textBefore: string, open: string, close: string): boolean {
  let balance = 0;
  for (const ch of textBefore) {
    if (ch === open) balance++;
    else if (ch === close && balance > 0) balance--;
  }
  return balance === 0;
}

export function shouldSkipAsciiQuote(textBefore: string, quote: string): boolean {
  return quote === "'" && /[A-Za-z0-9]$/.test(textBefore);
}

export function insertPairedText(
  view: EditorView,
  open: string,
  close = AUTO_PAIR_MAP[open] ?? open,
  rangeFrom?: number,
  rangeTo?: number,
): boolean {
  const { state, dispatch } = view;
  const from = rangeFrom ?? state.selection.from;
  const to = rangeTo ?? state.selection.to;
  const $from = state.doc.resolve(from);
  const $to = state.doc.resolve(to);
  if (view.composing || !$from.parent.isTextblock || !$to.parent.isTextblock) return false;
  // Insert at the two boundaries so selected marks and paragraphs are preserved.
  const tr = state.tr.insertText(close, to, to).insertText(open, from, from);
  tr.setSelection(TextSelection.create(tr.doc, from + open.length, to + open.length));
  dispatch(tr.scrollIntoView());
  view.focus();
  return true;
}

export function createAutoPairPlugin(isEnabled: () => boolean = () => true) {
  let lastHandledAt = 0;

  return new Plugin({
    props: {
      handleKeyDown(view, event) {
        if (
          !isEnabled() ||
          view.composing ||
          event.isComposing ||
          event.keyCode === 229 ||
          event.ctrlKey ||
          event.metaKey ||
          event.altKey
        )
          return false;

        if (event.key === "Backspace") {
          const { state } = view;
          const { from, empty, $from } = state.selection;
          if (!empty || !$from.parent.isTextblock || $from.parentOffset === 0) return false;
          const before = state.doc.textBetween(from - 1, from, "");
          const after =
            from < state.doc.content.size ? state.doc.textBetween(from, from + 1, "") : "";
          if (AUTO_PAIR_MAP[before] && AUTO_PAIR_MAP[before] === after) {
            view.dispatch(state.tr.delete(from - 1, from + 1).scrollIntoView());
            return true;
          }
        }
        return false;
      },

      handleTextInput(view, from, to, text) {
        if (!isEnabled() || view.composing) return false;

        const { state } = view;
        const $from = state.doc.resolve(from);
        if (!$from.parent.isTextblock) return false;

        // Some Chinese IMEs commit a full 2-char pair like “” or （） in a single text event.
        // Place the cursor right inside the pair (or wrap selected text).
        if (text.length === 2 && AUTO_PAIR_MAP[text[0]] === text[1]) {
          lastHandledAt = Date.now();
          return insertPairedText(view, text[0], text[1], from, to);
        }

        if (text.length !== 1) return false;

        const nextChar = to < state.doc.content.size ? state.doc.textBetween(to, to + 1, "") : "";
        const textBefore = $from.parent.textBetween(0, $from.parentOffset, "", " ");

        // Smart skip-over when cursor is right before an identical closing symbol.
        if (from === to && CLOSING_CHARS.has(text) && nextChar === text) {
          lastHandledAt = Date.now();
          view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, from + 1)).scrollIntoView());
          return true;
        }

        // Smart handling for Chinese closing quotes sent out-of-sync by Windows Pinyin toggle.
        const aliasedOpen = CLOSE_TO_OPEN_QUOTES[text];
        if (aliasedOpen) {
          const close = AUTO_PAIR_MAP[aliasedOpen];
          if (from !== to || isBalancedQuoteBefore(textBefore, aliasedOpen, close)) {
            lastHandledAt = Date.now();
            return insertPairedText(view, aliasedOpen, close, from, to);
          }
          return false;
        }

        const close = AUTO_PAIR_MAP[text];
        if (!close) return false;

        if (from === to && shouldSkipAsciiQuote(textBefore, text)) return false;

        lastHandledAt = Date.now();
        return insertPairedText(view, text, close, from, to);
      },

      handleDOMEvents: {
        compositionend(view, event) {
          if (!isEnabled()) return false;
          const data = event.data ?? "";
          if (!data || data.length > 2) return false;
          const triggeredAt = Date.now();

          // Run after ProseMirror's own 20ms endComposition flush on Windows Chromium/WebView2.
          setTimeout(() => {
            if (view.isDestroyed || view.composing || !isEnabled()) return;
            if (triggeredAt - lastHandledAt < 80 || Date.now() - lastHandledAt < 80) return;

            const { state } = view;
            const { from, empty, $from } = state.selection;
            if (!empty || !$from.parent.isTextblock) return;

            // Case 1: IME inserted a full empty pair like “” or （） with caret after the closer.
            if (data.length === 2 && AUTO_PAIR_MAP[data[0]] === data[1] && $from.parentOffset >= 2) {
              const committed = state.doc.textBetween(from - 2, from, "");
              if (committed === data) {
                lastHandledAt = Date.now();
                view.dispatch(
                  state.tr.setSelection(TextSelection.create(state.doc, from - 1)).scrollIntoView(),
                );
              }
              return;
            }

            // Case 2: IME committed a single punctuation mark directly via compositionend.
            if (data.length === 1 && $from.parentOffset >= 1) {
              const committed = state.doc.textBetween(from - 1, from, "");
              if (committed !== data) return;
              const nextChar =
                from < state.doc.content.size ? state.doc.textBetween(from, from + 1, "") : "";

              // Avoid duplicate closer if user typed matching closer right before existing one.
              if (CLOSING_CHARS.has(data) && nextChar === data) {
                lastHandledAt = Date.now();
                const tr = state.tr.delete(from - 1, from);
                tr.setSelection(TextSelection.create(tr.doc, from));
                view.dispatch(tr.scrollIntoView());
                return;
              }

              // Out-of-sync closing quote from Windows IME.
              const aliasedOpen = CLOSE_TO_OPEN_QUOTES[data];
              if (aliasedOpen) {
                const close = AUTO_PAIR_MAP[aliasedOpen];
                const beforeOpen = $from.parent.textBetween(0, $from.parentOffset - 1, "", " ");
                if (isBalancedQuoteBefore(beforeOpen, aliasedOpen, close)) {
                  lastHandledAt = Date.now();
                  const tr = state.tr.insertText(aliasedOpen + close, from - 1, from);
                  tr.setSelection(TextSelection.create(tr.doc, from));
                  view.dispatch(tr.scrollIntoView());
                }
                return;
              }

              // Normal opening punctuation mark.
              const close = AUTO_PAIR_MAP[data];
              if (close && nextChar !== close) {
                lastHandledAt = Date.now();
                const tr = state.tr.insertText(close, from, from);
                tr.setSelection(TextSelection.create(tr.doc, from));
                view.dispatch(tr.scrollIntoView());
              }
            }
          }, 30);

          return false;
        },
      },
    },
  });
}
