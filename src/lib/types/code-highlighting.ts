// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One coloured run of source text; `color` is a CSS colour, absent for plain text. */
export type HighlightedToken = {
  content: string;
  color: string | undefined;
};

/** One source line as its coloured runs, in order. */
export type HighlightedLine = HighlightedToken[];

/** What highlighting a block of source reads. */
export type HighlightCodeInput = {
  code: string;
  /** A Shiki language id or alias, or `PLAIN_TEXT_LANGUAGE`. */
  language: string;
};
