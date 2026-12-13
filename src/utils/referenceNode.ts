import { Node, mergeAttributes } from "@tiptap/core";

export type RefKind = "note" | "chapter";

export interface ReferenceAttrs {
  refType: RefKind;
  targetId: string;
  label: string;
  category: string;
}

export const ReferenceNode = Node.create({
  name: "reference",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      refType: {
        default: "note",
        parseHTML: (el) => el.getAttribute("data-ref-type") || "note",
        renderHTML: (attrs) => ({ "data-ref-type": attrs.refType }),
      },
      targetId: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-ref-id") || "",
        renderHTML: (attrs) => ({ "data-ref-id": attrs.targetId }),
      },
      label: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-ref-label") || el.textContent || "",
        renderHTML: (attrs) => ({ "data-ref-label": attrs.label }),
      },
      category: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-ref-cat") || "",
        renderHTML: (attrs) => ({ "data-ref-cat": attrs.category }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-ref-id]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      "span",
      mergeAttributes({ class: "inlineRef" }, HTMLAttributes),
      String(node.attrs.label || ""),
    ];
  },

  renderText({ node }) {
    return String(node.attrs.label || "");
  },
});
