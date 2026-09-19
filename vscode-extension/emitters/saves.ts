import { HARNESS_AGENT_SAVE_SUPPRESSION_MS } from "@/lib/constants/harness";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { countLineChanges } from "@/lib/helpers/workbench/count-line-changes";
import type { HarnessIdentity } from "@/lib/schemas";
import type { SessionEventDraft } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One manual save: its worktree-relative path and the content on either side of it. */
export type SaveReading = {
  path: string;
  previousContent: string;
  nextContent: string;
  worktreeId: string;
};

/** What decides whether a save is the candidate's or an agent's write landing on disk. */
export type IsAgentCausedSaveInput = {
  path: string;
  savedAtMs: number;
  recentAgentFileWrites: HarnessIdentity["recentAgentFileWrites"];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Best-effort: `/me` refreshes per flush, so a save that beats the next refresh
// of the write list can slip through, which the coverage story accepts.
/** True when a same-path agent write landed within the suppression window of the save. */
export function isAgentCausedSave({
  path,
  savedAtMs,
  recentAgentFileWrites,
}: IsAgentCausedSaveInput): boolean {
  return recentAgentFileWrites.some(
    (write) =>
      write.path === path &&
      Math.abs(savedAtMs - Date.parse(write.at)) <=
        HARNESS_AGENT_SAVE_SUPPRESSION_MS,
  );
}

/** Map one manual save to a file-saved draft, counting the lines it changed. */
export function toFileSavedDraft({
  path,
  previousContent,
  nextContent,
  worktreeId,
}: SaveReading): SessionEventDraft {
  const { added, removed } = countLineChanges(previousContent, nextContent);

  return {
    kind: AssessmentSessionEventKind.FileSaved,
    worktreeId,
    agentSessionId: null,
    payload: { path, linesAdded: added, linesRemoved: removed },
  };
}
