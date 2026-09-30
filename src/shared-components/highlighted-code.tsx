import { Fragment } from "react";
import type { HighlightedLine } from "@/lib/types/code-highlighting";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type HighlightedCodeLineProps = {
  line: HighlightedLine;
};

type HighlightedCodeProps = {
  lines: HighlightedLine[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Hook-free, so a server component and a client one draw tokens identically.
/** One highlighted source line as inline coloured runs. */
export function HighlightedCodeLine({ line }: HighlightedCodeLineProps) {
  return line.map((token, index) => (
    <span key={index} style={{ color: token.color }}>
      {token.content}
    </span>
  ));
}

// Inline runs joined by newlines, so the caller's `whitespace-pre*` and
// `line-clamp-*` apply exactly as they would to plain text.
/** Highlighted source lines, for a `whitespace-pre` or `whitespace-pre-wrap` container. */
export function HighlightedCode({ lines }: HighlightedCodeProps) {
  return lines.map((line, index) => (
    <Fragment key={index}>
      {index > 0 && "\n"}
      <HighlightedCodeLine line={line} />
    </Fragment>
  ));
}
