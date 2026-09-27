// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Whether the nested action button sends the draft or stops work already in flight. */
export enum NestedActionMode {
  Send = "send",
  Stop = "stop",
}

/** The key that sends the draft: bare Enter for chat, or Cmd/Ctrl+Enter where Enter is a newline. */
export enum NestedActionSubmitKey {
  Enter = "enter",
  ModEnter = "mod_enter",
}
