import { describe, expect, it } from "vitest";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { EditorView } from "@tiptap/pm/view";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  AUTO_PAIR_MAP,
  createAutoPairPlugin,
  isBalancedQuoteBefore,
  normalizeAutoPairOpen,
  shouldSkipAsciiQuote,
} from "./editorPairs";

const schema = getSchema([StarterKit]);

function mountView(text = "", enabled = true) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const doc = schema.node("doc", null, [
    schema.node("paragraph", null, text ? [schema.text(text)] : []),
  ]);
  const state = EditorState.create({
    doc,
    plugins: [createAutoPairPlugin(() => enabled)],
  });
  const view = new EditorView(host, {
    state,
    handleScrollToSelection: () => true,
  });
  return {
    view,
    cleanup: () => {
      view.destroy();
      host.remove();
    },
  };
}

function sendText(view: EditorView, text: string) {
  const { from, to } = view.state.selection;
  let handled = false;
  const deflt = () => view.state.tr.insertText(text, from, to);
  view.someProp("handleTextInput", (fn) => {
    if (fn(view, from, to, text, deflt)) {
      handled = true;
      return true;
    }
    return false;
  });
  if (!handled) {
    view.dispatch(view.state.tr.insertText(text, from, to));
  }
}

describe("editorPairs helpers", () => {
  it("normalizes closing Chinese quotes and tracks balance", () => {
    expect(normalizeAutoPairOpen("“")).toBe("“");
    expect(normalizeAutoPairOpen("”")).toBe("“");
    expect(normalizeAutoPairOpen("’")).toBe("‘");
    expect(normalizeAutoPairOpen("「")).toBe("「");
    expect(isBalancedQuoteBefore("", "“", "”")).toBe(true);
    expect(isBalancedQuoteBefore("“你好”", "“", "”")).toBe(true);
    expect(isBalancedQuoteBefore("“未闭合", "“", "”")).toBe(false);
    expect(shouldSkipAsciiQuote("don", "'")).toBe(true);
    expect(shouldSkipAsciiQuote(" ", "'")).toBe(false);
    expect(AUTO_PAIR_MAP["『"]).toBe("』");
    expect(AUTO_PAIR_MAP["("]).toBe(")");
  });
});

describe("createAutoPairPlugin", () => {
  it("auto-pairs Chinese & English openers with cursor in the middle and skips closers", () => {
    const { view, cleanup } = mountView("");
    try {
      sendText(view, "「");
      expect(view.state.doc.textContent).toBe("「」");
      expect(view.state.selection.from).toBe(2);

      sendText(view, "雾起时");
      expect(view.state.doc.textContent).toBe("「雾起时」");
      expect(view.state.selection.from).toBe(5);

      sendText(view, "」");
      expect(view.state.doc.textContent).toBe("「雾起时」");
      expect(view.state.selection.from).toBe(6);

      sendText(view, "(");
      expect(view.state.doc.textContent).toBe("「雾起时」()");
      expect(view.state.selection.from).toBe(7);
    } finally {
      cleanup();
    }
  });

  it("handles IME 2-char pair commits by placing cursor in the middle", () => {
    const { view, cleanup } = mountView("");
    try {
      sendText(view, "“”");
      expect(view.state.doc.textContent).toBe("“”");
      expect(view.state.selection.from).toBe(2);
      sendText(view, "你好");
      expect(view.state.doc.textContent).toBe("“你好”");
    } finally {
      cleanup();
    }
  });

  it("handles out-of-sync closing quote vs unclosed quote intelligently", () => {
    const { view, cleanup } = mountView("“前面”");
    try {
      // Place cursor at end after balanced quotes -> ” starts a new pair
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 5)));
      sendText(view, "”");
      expect(view.state.doc.textContent).toBe("“前面”“”");
      expect(view.state.selection.from).toBe(6);
    } finally {
      cleanup();
    }

    const unclosed = mountView("“还没关");
    try {
      unclosed.view.dispatch(
        unclosed.view.state.tr.setSelection(TextSelection.create(unclosed.view.state.doc, 5)),
      );
      sendText(unclosed.view, "”");
      expect(unclosed.view.state.doc.textContent).toBe("“还没关”");
    } finally {
      unclosed.cleanup();
    }
  });

  it("wraps selected text and supports paired backspace", () => {
    const { view, cleanup } = mountView("白露渡");
    try {
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 4)));
      sendText(view, "《");
      expect(view.state.doc.textContent).toBe("《白露渡》");
      expect(view.state.selection.from).toBe(2);
      expect(view.state.selection.to).toBe(5);
    } finally {
      cleanup();
    }

    const emptyPair = mountView("");
    try {
      sendText(emptyPair.view, "（");
      expect(emptyPair.view.state.doc.textContent).toBe("（）");
      let handled = false;
      emptyPair.view.someProp("handleKeyDown", (fn) => {
        if (fn(emptyPair.view, new KeyboardEvent("keydown", { key: "Backspace" }))) {
          handled = true;
          return true;
        }
        return false;
      });
      expect(handled).toBe(true);
      expect(emptyPair.view.state.doc.textContent).toBe("");
    } finally {
      emptyPair.cleanup();
    }
  });

  it("does not auto-pair apostrophes inside English contractions or when disabled", () => {
    const { view, cleanup } = mountView("don");
    try {
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 4)));
      sendText(view, "'");
      expect(view.state.doc.textContent).toBe("don'");
    } finally {
      cleanup();
    }

    const disabled = mountView("", false);
    try {
      sendText(disabled.view, "「");
      expect(disabled.view.state.doc.textContent).toBe("「");
    } finally {
      disabled.cleanup();
    }
  });

  it("handles IME compositionend fallback for both single opener and 2-char pair commits", async () => {
    const single = mountView("");
    try {
      // Simulate IME inserting single opener directly into doc then firing compositionend
      single.view.dispatch(single.view.state.tr.insertText("（", 1, 1));
      single.view.someProp("handleDOMEvents", (handlers) => {
        handlers.compositionend?.(
          single.view,
          new CompositionEvent("compositionend", { data: "（" }),
        );
        return false;
      });
      await new Promise((r) => setTimeout(r, 45));
      expect(single.view.state.doc.textContent).toBe("（）");
      expect(single.view.state.selection.from).toBe(2);
    } finally {
      single.cleanup();
    }

    const pair = mountView("");
    try {
      pair.view.dispatch(pair.view.state.tr.insertText("“”", 1, 1));
      pair.view.someProp("handleDOMEvents", (handlers) => {
        handlers.compositionend?.(pair.view, new CompositionEvent("compositionend", { data: "“”" }));
        return false;
      });
      await new Promise((r) => setTimeout(r, 45));
      expect(pair.view.state.doc.textContent).toBe("“”");
      expect(pair.view.state.selection.from).toBe(2);
    } finally {
      pair.cleanup();
    }
  });
});
