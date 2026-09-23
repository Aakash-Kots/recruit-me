import { HARNESS_CLAUDE_HOOK_EVENTS } from "@/lib/constants/harness";
import type { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  HarnessHookTransport,
  HarnessRouteSegment,
} from "@/lib/enums/harness";
import { buildClaudeCaptureSettings } from "@/lib/helpers/harness/build-claude-capture-settings";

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
  /** The disclosure the candidate accepted; only events it covers are registered. */
  disclosureVersion: AssessmentDisclosureVersion;
};

type BuildSettingsHeredocBodyInput = Pick<
  RenderClaudeSetupScriptInput,
  "transport" | "disclosureVersion"
>;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// `$HOOK_URL` and `$PUSH_TOKEN` are left as shell variables the runtime expands
// inside the script's heredoc; any `${…}` is escaped so it reaches the hook's shell.
function buildSettingsHeredocBody({
  transport,
  disclosureVersion,
}: BuildSettingsHeredocBodyInput): string {
  const settings = buildClaudeCaptureSettings({
    registrations: HARNESS_CLAUDE_HOOK_EVENTS.filter(
      (registration) => registration.sinceDisclosureVersion <= disclosureVersion,
    ),
    transport,
    hookUrl: "$HOOK_URL",
    bearerToken: "$PUSH_TOKEN",
  });
  return JSON.stringify(settings, null, 2).replaceAll("${", "\\${");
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
  disclosureVersion,
}: RenderClaudeSetupScriptInput): string {
  const settingsJson = buildSettingsHeredocBody({ transport, disclosureVersion });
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
