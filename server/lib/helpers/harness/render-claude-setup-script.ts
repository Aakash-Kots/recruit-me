import {
  HARNESS_HOOK_SESSION_END_TIMEOUT_SECONDS,
  HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
} from "@/lib/constants/harness";
import {
  ClaudeHookEventName,
  HarnessHookTransport,
  HarnessRouteSegment,
} from "@/lib/enums/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RenderClaudeSetupScriptInput = {
  /** The public origin the hook posts to, from WORKBENCH_API_PUBLIC_URL. */
  apiOrigin: string;
  /** The short-lived setup token the script exchanges for a push token. */
  setupToken: string;
  /** Which hook transport to write: synchronous http, or an async curl command. */
  transport: HarnessHookTransport;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Every turn-time event shares one budget; SessionEnd gets a tighter one so a
// slow answer during an outage never holds the terminal open on exit.
const EVENT_TIMEOUT_SECONDS: Record<ClaudeHookEventName, number> = {
  [ClaudeHookEventName.SessionStart]: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
  [ClaudeHookEventName.UserPromptSubmit]: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
  [ClaudeHookEventName.PostToolUse]: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
  [ClaudeHookEventName.PostToolUseFailure]: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
  [ClaudeHookEventName.Stop]: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
  [ClaudeHookEventName.StopFailure]: HARNESS_HOOK_TURN_TIMEOUT_SECONDS,
  [ClaudeHookEventName.SessionEnd]: HARNESS_HOOK_SESSION_END_TIMEOUT_SECONDS,
};

// A command hook truncates on the client, so a huge Read output never fills the
// pipe; async keeps it off the turn's critical path.
const COMMAND_HOOK_MAX_BYTES = 1_000_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// `$HOOK_URL` and `$PUSH_TOKEN` are left as shell variables the runtime expands
// inside the script's heredoc, so the push token never rides in this served text.
function buildSettingsJson(transport: HarnessHookTransport): string {
  const hooks = Object.fromEntries(
    Object.entries(EVENT_TIMEOUT_SECONDS).map(([event, timeout]) => [
      event,
      [
        {
          hooks: [
            transport === HarnessHookTransport.Http
              ? {
                  type: HarnessHookTransport.Http,
                  url: "$HOOK_URL",
                  headers: { Authorization: "Bearer $PUSH_TOKEN" },
                  timeout,
                }
              : {
                  type: HarnessHookTransport.Command,
                  command: `head -c ${COMMAND_HOOK_MAX_BYTES} | curl -sS --max-time ${timeout} --retry 2 --data-binary @- -H 'Content-Type: application/json' -H 'Authorization: Bearer $PUSH_TOKEN' "$HOOK_URL"`,
                  timeout,
                  async: true,
                },
          ],
        },
      ],
    ]),
  );
  const settings =
    transport === HarnessHookTransport.Http
      ? { allowedHttpHookUrls: ["$HOOK_URL"], hooks }
      : { hooks };
  return JSON.stringify(settings, null, 2);
}

// /////////////////////////////////////////////
/* Renderer */
// /////////////////////////////////////////////

// POSIX sh, not bash: the one-liner may run under dash or busybox. The push token
// is fetched at runtime and never overwrites an existing local settings file.
/** Render the POSIX install script the setup one-liner pipes into `sh`. */
export function renderClaudeSetupScript({
  apiOrigin,
  setupToken,
  transport,
}: RenderClaudeSetupScriptInput): string {
  const settingsJson = buildSettingsJson(transport);
  return `#!/bin/sh
set -eu

API_ORIGIN='${apiOrigin}'
SETUP_TOKEN='${setupToken}'
HOOK_URL="$API_ORIGIN/api/harness/hooks/${HarnessRouteSegment.ClaudeCode}"
SETTINGS_DIR='.claude'
SETTINGS_FILE="$SETTINGS_DIR/settings.local.json"

EXCHANGE=$(curl -fsS -X POST "$API_ORIGIN/api/harness/setup/exchange" \\
  -H 'Content-Type: application/json' \\
  -d "{\\"token\\":\\"$SETUP_TOKEN\\"}") || {
  echo 'recruit-me: could not reach the harness to exchange the setup token.' >&2
  exit 1
}
PUSH_TOKEN=$(printf '%s' "$EXCHANGE" | sed -n 's/.*"pushToken":"\\([^"]*\\)".*/\\1/p')
if [ -z "$PUSH_TOKEN" ]; then
  echo 'recruit-me: this setup link is invalid or expired. Reopen the connect card for a fresh one.' >&2
  exit 1
fi

emit_settings() {
  cat <<HOOK_SETTINGS_EOF
${settingsJson}
HOOK_SETTINGS_EOF
}

if [ -e "$SETTINGS_FILE" ]; then
  echo "recruit-me: $SETTINGS_FILE already exists; not overwriting it." >&2
  echo 'recruit-me: add the hooks below to it by hand (substitute the printed token):' >&2
  PUSH_TOKEN="$PUSH_TOKEN" HOOK_URL="$HOOK_URL" emit_settings >&2
  exit 1
fi

mkdir -p "$SETTINGS_DIR"
PUSH_TOKEN="$PUSH_TOKEN" HOOK_URL="$HOOK_URL" emit_settings > "$SETTINGS_FILE"

if [ -d .git ]; then
  mkdir -p .git/info
  if ! grep -qxF "$SETTINGS_FILE" .git/info/exclude 2>/dev/null; then
    printf '%s\\n' "$SETTINGS_FILE" >> .git/info/exclude
  fi
fi

echo 'recruit-me: connected. Start \`claude\` in this directory and your activity is captured.'
echo "recruit-me: to disconnect, delete $SETTINGS_FILE."
`;
}
