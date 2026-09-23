import { HARNESS_CLAUDE_HOOK_EVENTS } from "@/lib/constants/harness";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import type { ClaudeHookEvent } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ShouldIngestClaudeHookEventInput = {
  event: ClaudeHookEvent;
  /** The disclosure the candidate accepted. */
  disclosureVersion: AssessmentDisclosureVersion;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A hand-edited settings file can register any event, so the candidate's stamped
// disclosure, not the file, decides what is kept. Sub-agents are a V5 promise,
// and one with no type is Claude Code's own (compaction, `/btw`), not the candidate's.
/** Whether a hook falls inside what the candidate's accepted disclosure covers. */
export function shouldIngestClaudeHookEvent({
  event,
  disclosureVersion,
}: ShouldIngestClaudeHookEventInput): boolean {
  const registration = HARNESS_CLAUDE_HOOK_EVENTS.find(
    (entry) => entry.event === event.hook_event_name,
  );
  if (!registration || registration.sinceDisclosureVersion > disclosureVersion) {
    return false;
  }
  if (event.agent_id === undefined) return true;
  return (
    disclosureVersion >= AssessmentDisclosureVersion.V5 &&
    Boolean(event.agent_type)
  );
}
