// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Whether a typewriter is adding characters or taking them away. */
export enum TypewriterDirection {
  Typing = "typing",
  Erasing = "erasing",
}

/** Everything that can change a cycling typewriter's state. */
export enum TypewriterLinesDispatchKind {
  /** The current line finished typing or finished erasing. */
  FinishLine = "finish_line",
  /** The hold on a fully typed line ran out. */
  StartErasing = "start_erasing",
}
