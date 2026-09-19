import { AgentSystemNoteKind, AgentSystemNoteViewKind } from "@/lib/enums/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The persisted note kinds and their render-only view kinds share strings today,
// but the mapping is explicit so a new persisted note never falls through silently.
/** Map a persisted system note to the view kind the chat renders it as. */
export function toSystemNoteViewKind(
  note: AgentSystemNoteKind,
): AgentSystemNoteViewKind.SandboxRecreated | AgentSystemNoteViewKind.RedactedOnDevice {
  switch (note) {
    case AgentSystemNoteKind.SandboxRecreated:
      return AgentSystemNoteViewKind.SandboxRecreated;
    case AgentSystemNoteKind.RedactedOnDevice:
      return AgentSystemNoteViewKind.RedactedOnDevice;
  }
}
