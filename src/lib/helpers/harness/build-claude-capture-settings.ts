import { HARNESS_HOST_HEADER } from "@/lib/constants/harness";
import { HarnessHookHost, HarnessHookTransport } from "@/lib/enums/harness";
import type {
  ClaudeCaptureSettings,
  ClaudeHookHandler,
  ClaudeHookRegistration,
} from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildClaudeCaptureSettingsInput = {
  registrations: readonly ClaudeHookRegistration[];
  /** The transport for every event that is not command-only. */
  transport: HarnessHookTransport;
  hookUrl: string;
  bearerToken: string;
};

type BuildClaudeHookHandlerInput = Omit<
  BuildClaudeCaptureSettingsInput,
  "registrations"
> & {
  registration: ClaudeHookRegistration;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A command hook truncates on the client, so a huge Read output never fills the
// pipe; async keeps it off the turn's critical path.
const COMMAND_HOOK_MAX_BYTES = 1_000_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Output is discarded and failure swallowed: SessionStart stdout would otherwise
// land in the model's context, and a dead endpoint must never surface as an error.
function buildClaudeHookHandler({
  registration,
  transport,
  hookUrl,
  bearerToken,
}: BuildClaudeHookHandlerInput): ClaudeHookHandler {
  if (transport === HarnessHookTransport.Http && !registration.commandOnly) {
    return {
      type: HarnessHookTransport.Http,
      url: hookUrl,
      headers: { Authorization: `Bearer ${bearerToken}` },
      timeout: registration.timeoutSeconds,
    };
  }
  return {
    type: HarnessHookTransport.Command,
    command: `head -c ${COMMAND_HOOK_MAX_BYTES} | curl -sS --max-time ${registration.timeoutSeconds} --retry 2 --data-binary @- -H 'Content-Type: application/json' -H 'Authorization: Bearer ${bearerToken}' -H "${HARNESS_HOST_HEADER}: \${CURSOR_VERSION:+${HarnessHookHost.Cursor}}" "${hookUrl}" >/dev/null 2>&1 || true`,
    timeout: registration.timeoutSeconds,
    async: true,
  };
}

// /////////////////////////////////////////////
/* Builder */
// /////////////////////////////////////////////

// The one place a hook registration becomes settings JSON, so the setup one-liner
// and the committed file can never disagree about an event's shape.
/** Build the hooks and http allowlist a Claude Code settings file needs for capture. */
export function buildClaudeCaptureSettings({
  registrations,
  transport,
  hookUrl,
  bearerToken,
}: BuildClaudeCaptureSettingsInput): ClaudeCaptureSettings {
  // Grouped, not keyed, so two registrations on one event (PreToolUse's edit and
  // shell matchers) each keep their own matcher group.
  const hooks = Object.fromEntries(
    Object.entries(
      Object.groupBy(registrations, (registration) => registration.event),
    ).map(([event, eventRegistrations = []]) => [
      event,
      eventRegistrations.map((registration) => ({
        ...(registration.matcher ? { matcher: registration.matcher } : {}),
        hooks: [
          buildClaudeHookHandler({
            registration,
            transport,
            hookUrl,
            bearerToken,
          }),
        ],
      })),
    ]),
  );
  return transport === HarnessHookTransport.Http
    ? { allowedHttpHookUrls: [hookUrl], hooks }
    : { hooks };
}
