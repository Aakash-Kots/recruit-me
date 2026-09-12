import { HighlightStyle } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";

// /////////////////////////////////////////////
/* Editor theme */
// /////////////////////////////////////////////

// Chrome is pure aliasing onto the app's semantic tokens, so the editor tracks
// light and dark exactly like the rest of the workbench with no second palette.
/** The CodeMirror chrome theme, mapping every surface to an app token. */
export const workbenchEditorTheme = EditorView.theme({
  "&": {
    height: "100%",
    color: "var(--foreground)",
    backgroundColor: "var(--card)",
    fontFamily: "var(--font-mono)",
  },
  ".cm-content": {
    caretColor: "var(--primary)",
    fontFamily: "var(--font-mono)",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--primary)",
  },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
    {
      backgroundColor: "var(--accent)",
      color: "var(--accent-foreground)",
    },
  ".cm-activeLine": {
    backgroundColor: "color-mix(in oklch, var(--muted) 60%, transparent)",
  },
  ".cm-gutters": {
    color: "var(--muted-foreground)",
    backgroundColor: "var(--card)",
    border: "none",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "color-mix(in oklch, var(--muted) 60%, transparent)",
  },
  ".cm-foldPlaceholder": {
    color: "var(--muted-foreground)",
    backgroundColor: "transparent",
    border: "none",
  },
  ".cm-matchingBracket, &.cm-focused .cm-matchingBracket": {
    backgroundColor: "var(--accent)",
    outline: "none",
  },
  ".cm-searchMatch": {
    backgroundColor: "var(--accent)",
  },
});

// /////////////////////////////////////////////
/* Syntax highlighting */
// /////////////////////////////////////////////

// The one place the green-mono chart/contrib ramp is insufficient, so code reads
// from its own dedicated `--cm-*` group tuned for both modes.
/** The lezer-tag-to-`--cm-*`-token mapping the editor and diff share. */
export const workbenchHighlightStyle = HighlightStyle.define([
  {
    tag: [
      tags.keyword,
      tags.controlKeyword,
      tags.moduleKeyword,
      tags.operatorKeyword,
    ],
    color: "var(--cm-keyword)",
  },
  {
    tag: [tags.string, tags.special(tags.string), tags.regexp],
    color: "var(--cm-string)",
  },
  {
    tag: [tags.lineComment, tags.blockComment, tags.docComment],
    color: "var(--cm-comment)",
    fontStyle: "italic",
  },
  { tag: [tags.number, tags.bool, tags.null], color: "var(--cm-number)" },
  {
    tag: [
      tags.function(tags.variableName),
      tags.function(tags.definition(tags.variableName)),
    ],
    color: "var(--cm-function)",
  },
  {
    tag: [tags.typeName, tags.className, tags.namespace],
    color: "var(--cm-type)",
  },
  { tag: [tags.propertyName], color: "var(--cm-property)" },
  { tag: [tags.attributeName], color: "var(--cm-attribute)" },
  {
    tag: [tags.operator, tags.punctuation, tags.bracket],
    color: "var(--cm-punctuation)",
  },
  { tag: [tags.tagName], color: "var(--cm-tag)" },
  { tag: [tags.invalid], color: "var(--destructive)" },
]);
