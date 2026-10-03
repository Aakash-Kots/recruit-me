import { ClaudeHookEventName } from "@/lib/enums/harness";
import type { ClaudeHookEvent } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The hook's natural key for what it reports; null when it carries nothing
// stable, so a redelivery cannot be told apart from a genuine repeat.
/** The id a Claude hook carries for the thing it reports, or null when it has none. */
export function toClaudeHookDiscriminator(
  event: ClaudeHookEvent,
): string | null {
  switch (event.hook_event_name) {
    // Keyed so a copy from a second settings file dedups; two genuine resumes
    // of one session collapse to one, which only loses a lifecycle marker.
    case ClaudeHookEventName.SessionStart:
      return `${event.source ?? ""}|${event.transcript_path ?? ""}`;
    case ClaudeHookEventName.UserPromptSubmit:
    case ClaudeHookEventName.UserPromptExpansion:
    case ClaudeHookEventName.Stop:
    case ClaudeHookEventName.StopFailure:
      return event.prompt_id ?? null;
    case ClaudeHookEventName.PreToolUse:
    case ClaudeHookEventName.PostToolUse:
    case ClaudeHookEventName.PostToolUseFailure:
      return event.tool_use_id ?? null;
    // The first call's id is unique to this batch, so a redelivery dedups.
    case ClaudeHookEventName.PostToolBatch:
      return event.tool_calls[0]?.tool_use_id ?? null;
    case ClaudeHookEventName.SubagentStart:
    case ClaudeHookEventName.SubagentStop:
      return event.agent_id;
    // A resume reloads the same files for the same reason, so it dedups.
    case ClaudeHookEventName.InstructionsLoaded:
      return `${event.load_reason}|${event.file_path}`;
    case ClaudeHookEventName.TaskCreated:
    case ClaudeHookEventName.TaskCompleted:
      return event.task_id;
    case ClaudeHookEventName.SessionEnd:
    case ClaudeHookEventName.PermissionRequest:
    case ClaudeHookEventName.PermissionDenied:
    case ClaudeHookEventName.Notification:
    case ClaudeHookEventName.PreCompact:
    case ClaudeHookEventName.PostCompact:
    case ClaudeHookEventName.ConfigChange:
    case ClaudeHookEventName.PostModelSwitch:
    case ClaudeHookEventName.CwdChanged:
      return null;
  }
}
