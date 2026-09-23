import {
  AgentSystemNoteKind,
  AgentSystemNoteViewKind,
  AgentTranscriptEntryKind,
} from "@/lib/enums/workbench";
import type { AgentTranscriptEntry } from "@/lib/schemas";
import type { AgentSystemNoteView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SystemNoteEntry = Extract<
  AgentTranscriptEntry,
  { kind: AgentTranscriptEntryKind.SystemNote }
>;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The persisted note kinds and their render-only view kinds share strings today,
// but the mapping is explicit so a new persisted note never falls through silently.
/** Map a persisted system note to the view the chat renders it as. */
export function toSystemNoteView(entry: SystemNoteEntry): AgentSystemNoteView {
  switch (entry.note) {
    case AgentSystemNoteKind.SandboxRecreated:
      return { kind: AgentSystemNoteViewKind.SandboxRecreated };
    case AgentSystemNoteKind.RedactedOnDevice:
      return { kind: AgentSystemNoteViewKind.RedactedOnDevice };
    case AgentSystemNoteKind.ContextCompacted:
      return {
        kind: AgentSystemNoteViewKind.ContextCompacted,
        summary: entry.detail ?? null,
      };
  }
}
