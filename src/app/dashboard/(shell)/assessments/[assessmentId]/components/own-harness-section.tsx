"use client";

import {
  CheckCircle,
  CircleNotch,
  Copy,
  Plugs,
  PuzzlePiece,
  Terminal,
} from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { mintHarnessPushToken } from "@/app/dashboard/actions";
import {
  HARNESS_COMMITTED_SETTINGS_PATH,
  HARNESS_EXTENSION_MARKETPLACE_URL,
  HARNESS_PROVIDER_ROUTE_SEGMENTS,
} from "@/lib/constants/harness";
import { AGENT_PROVIDER_LABELS } from "@/lib/constants/workbench";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import type { HarnessActivity, HarnessConnection } from "@/lib/types/harness";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OwnHarnessSectionProps = {
  assessmentId: string;
  activity: HarnessActivity;
};

type ConnectFlowProps = {
  assessmentId: string;
  generateLabel: string;
  renderConnection: (connection: HarnessConnection) => ReactNode;
};

type ConnectionInstructionsProps = {
  connection: HarnessConnection;
  provider: AgentProviderKind;
};

type ProviderPickerProps = {
  selectedProvider: AgentProviderKind;
  onSelect: (provider: AgentProviderKind) => void;
};

type CopyableCommandProps = {
  label: string;
  command: string;
};

type ConnectedStatusProps = {
  activity: HarnessActivity;
};

type ActivityStatusProps = {
  activity: HarnessActivity;
};

type CommittedCaptureStatusProps = {
  assessmentId: string;
  activity: HarnessActivity;
  captureSettingsSha: string;
};

type ExtensionConnectProps = {
  assessmentId: string;
};

type ManualConnectProps = {
  assessmentId: string;
  activity: HarnessActivity;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The order the provider toggles render in; Claude Code is the default first.
const PROVIDER_OPTIONS: readonly AgentProviderKind[] = [
  AgentProviderKind.ClaudeCode,
  AgentProviderKind.Copilot,
];

// Copilot reads Claude Code's settings file and http hooks, so the same one-liner
// wires it up; only this copy tells the candidate which agent to start.
const PROVIDER_BLURBS: Record<AgentProviderKind, string> = {
  [AgentProviderKind.ClaudeCode]:
    "Work this assessment in your own Claude Code. Run one command in your clone and every prompt, tool call, and reply is pushed here as you work — nothing is installed and nothing is committed to the repo.",
  [AgentProviderKind.Copilot]:
    "Work this assessment in GitHub Copilot. Run one command in your clone and every prompt, tool call, and reply is pushed here as you work — nothing is installed and nothing is committed to the repo.",
};

const SHORT_SHA_LENGTH = 7;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The candidate pipes this into `sh`; it exchanges the setup token for a push
// token, writes .claude/settings.local.json, and git-ignores it locally.
function toSetupCommand(
  connection: HarnessConnection,
  provider: AgentProviderKind,
): string {
  const segment = HARNESS_PROVIDER_ROUTE_SEGMENTS[provider];
  return `curl -fsSL "${connection.apiOrigin}/api/harness/setup/${segment}?token=${connection.setupToken}" | sh`;
}

// The published CLI is the install path for Windows and anyone who will not pipe
// to sh: it spools on-device, redacts locally, and enriches turns with token use.
function toCliCommand(connection: HarnessConnection): string {
  return `npx @recruit-me/cli connect ${connection.pushToken} --api ${connection.apiOrigin}`;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** A read-only command with a copy button. */
function CopyableCommand({ label, command }: CopyableCommandProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(command);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs">{label}</span>
      <div className="flex items-stretch gap-2">
        <code className="bg-muted flex-1 rounded px-2 py-1 font-mono text-xs break-all">
          {command}
        </code>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="shrink-0 cursor-pointer"
          onClick={handleCopy}
          aria-label={copied ? "Copied" : "Copy command"}
        >
          {copied ? <CheckCircle aria-hidden /> : <Copy aria-hidden />}
        </Button>
      </div>
    </div>
  );
}

/** A radio row that picks which coding agent the candidate will connect. */
function ProviderPicker({ selectedProvider, onSelect }: ProviderPickerProps) {
  return (
    <div role="radiogroup" aria-label="Coding agent" className="flex gap-2">
      {PROVIDER_OPTIONS.map((provider) => {
        const isSelected = provider === selectedProvider;
        return (
          <Button
            key={provider}
            type="button"
            role="radio"
            aria-checked={isSelected}
            variant={isSelected ? "default" : "outline"}
            size="sm"
            className="cursor-pointer"
            onClick={() => onSelect(provider)}
          >
            {AGENT_PROVIDER_LABELS[provider]}
          </Button>
        );
      })}
    </div>
  );
}

// The one-liner is the happy path; the fallback lets a candidate who will not
// pipe to sh configure the hook by hand from the same tokens.
/** The install one-liner plus the manual origin/token fallback. */
function ConnectionInstructions({
  connection,
  provider,
}: ConnectionInstructionsProps) {
  return (
    <div className="flex flex-col gap-4">
      <CopyableCommand
        label="Run this in your assessment clone"
        command={toSetupCommand(connection, provider)}
      />
      <CopyableCommand
        label="Or, with the CLI (Windows, offline spooling, on-device redaction)"
        command={toCliCommand(connection)}
      />
      <div className="border-border flex flex-col gap-2 border-t pt-3">
        <span className="text-muted-foreground text-xs">
          Prefer to configure the hook by hand? Use these directly.
        </span>
        <CopyableCommand label="Ingest origin" command={connection.apiOrigin} />
        <CopyableCommand label="Push token" command={connection.pushToken} />
      </div>
      <div className="border-border flex flex-col gap-2 border-t pt-3">
        <span className="text-muted-foreground text-xs">
          Using VS Code, Cursor, or Windsurf? Install the extension and connect it
          with the ingest origin and push token above — it reports your editor
          presence, saves, and diff review alongside the hooks.
        </span>
        <a
          href={HARNESS_EXTENSION_MARKETPLACE_URL}
          target="_blank"
          rel="noreferrer"
          className="text-primary flex w-fit cursor-pointer items-center gap-1 text-xs underline"
        >
          <PuzzlePiece aria-hidden />
          Get the recruit-me editor extension
        </a>
      </div>
      <WaitingForActivity />
    </div>
  );
}

/** The spinner shown until the first harness event lands. */
function WaitingForActivity() {
  return (
    <div className="text-muted-foreground flex items-center gap-2 text-xs">
      <CircleNotch className="animate-spin" aria-hidden />
      Waiting for the first activity from your harness…
    </div>
  );
}

/** The token generator and, once minted, whatever the caller renders from the connection. */
function ConnectFlow({
  assessmentId,
  generateLabel,
  renderConnection,
}: ConnectFlowProps) {
  const [connection, setConnection] = useState<HarnessConnection | null>(null);
  const [isMinting, setIsMinting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleGenerate() {
    setIsMinting(true);
    setErrorMessage(null);
    const result = await mintHarnessPushToken({ assessmentId });
    setIsMinting(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }
    setConnection(result.data);
  }

  if (connection !== null) return renderConnection(connection);

  return (
    <div className="flex flex-col gap-2">
      <PrimaryCtaButton
        type="button"
        className="w-fit cursor-pointer"
        disabled={isMinting}
        onClick={handleGenerate}
      >
        <Plugs aria-hidden />
        {isMinting ? "Generating…" : generateLabel}
      </PrimaryCtaButton>
      {errorMessage === null ? null : (
        <span className="text-destructive text-xs">{errorMessage}</span>
      )}
    </div>
  );
}

/** The confirmed-connected state once the first harness event has landed. */
function ConnectedStatus({ activity }: ConnectedStatusProps) {
  return (
    <div className="text-muted-foreground flex items-center gap-2 text-sm">
      <CheckCircle className="text-primary" aria-hidden />
      Connected — {activity.eventCount} events received
      {activity.firstActivityAt === null
        ? ""
        : `, first on ${formatCalendarDate(activity.firstActivityAt)}`}
      .
    </div>
  );
}

/** Connected once any event has landed, waiting before then. */
function ActivityStatus({ activity }: ActivityStatusProps) {
  return activity.eventCount > 0 ? (
    <ConnectedStatus activity={activity} />
  ) : (
    <WaitingForActivity />
  );
}

// The extension reports editor behavior on its own channel, so it still needs a
// push token even when the Claude hooks come from the committed settings file.
/** The editor extension link plus a token reveal carrying only the origin and push token. */
function ExtensionConnect({ assessmentId }: ExtensionConnectProps) {
  return (
    <div className="border-border flex flex-col gap-2 border-t pt-3">
      <span className="text-muted-foreground text-xs">
        Using VS Code, Cursor, or Windsurf? Install the extension and connect it
        with a push token — it reports your editor presence, saves, and diff
        review alongside Claude Code.
      </span>
      <a
        href={HARNESS_EXTENSION_MARKETPLACE_URL}
        target="_blank"
        rel="noreferrer"
        className="text-primary flex w-fit cursor-pointer items-center gap-1 text-xs underline"
      >
        <PuzzlePiece aria-hidden />
        Get the recruit-me editor extension
      </a>
      <ConnectFlow
        assessmentId={assessmentId}
        generateLabel="Generate extension token"
        renderConnection={(connection) => (
          <div className="flex flex-col gap-2">
            <CopyableCommand label="Ingest origin" command={connection.apiOrigin} />
            <CopyableCommand label="Push token" command={connection.pushToken} />
          </div>
        )}
      />
    </div>
  );
}

// The settings file is the candidate's to change; the warning is for a change they
// did not make, since a hook command runs on their machine the next time claude starts.
/** The status-only card for a repository whose capture settings were committed at provisioning. */
function CommittedCaptureStatus({
  assessmentId,
  activity,
  captureSettingsSha,
}: CommittedCaptureStatusProps) {
  const { captureConfigChange } = activity;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-sm text-pretty">
        Capture is built into this repository: start{" "}
        <code className="font-mono">claude</code> at the repository root of any
        clone or worktree, and every prompt, tool call, and reply is reported
        here. There is nothing to install.
      </p>
      <ActivityStatus activity={activity} />
      <div className="text-muted-foreground flex flex-col gap-1 text-xs text-pretty">
        <span>
          The capture settings live in{" "}
          <code className="font-mono">{HARNESS_COMMITTED_SETTINGS_PATH}</code>,
          added in commit{" "}
          <code className="text-foreground font-mono">
            {captureSettingsSha.slice(0, SHORT_SHA_LENGTH)}
          </code>
          . If that file changes and you didn&apos;t change it, don&apos;t run
          Claude Code until you&apos;ve read the diff.
        </span>
        <span>
          You can change the capture configuration; any change is visible to the
          reviewer.
        </span>
        {captureConfigChange === null ? null : (
          <span>
            The capture configuration was changed in commit{" "}
            <code className="text-foreground font-mono">
              {captureConfigChange.sha.slice(0, SHORT_SHA_LENGTH)}
            </code>{" "}
            on {formatCalendarDate(captureConfigChange.modifiedAt)}.
          </span>
        )}
      </div>
      <ExtensionConnect assessmentId={assessmentId} />
    </div>
  );
}

/** The provider picker and install flow for a repository without committed capture. */
function ManualConnect({ assessmentId, activity }: ManualConnectProps) {
  const [selectedProvider, setSelectedProvider] = useState<AgentProviderKind>(
    AgentProviderKind.ClaudeCode,
  );

  return (
    <>
      <p className="text-muted-foreground text-sm text-pretty">
        {PROVIDER_BLURBS[selectedProvider]}
      </p>
      {activity.eventCount > 0 ? (
        <ConnectedStatus activity={activity} />
      ) : (
        <>
          <ProviderPicker
            selectedProvider={selectedProvider}
            onSelect={setSelectedProvider}
          />
          <ConnectFlow
            assessmentId={assessmentId}
            generateLabel="Generate connect command"
            renderConnection={(connection) => (
              <ConnectionInstructions
                connection={connection}
                provider={selectedProvider}
              />
            )}
          />
        </>
      )}
    </>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A committed settings file makes the one-liner redundant and its hook events are
// dropped server-side, so that card is status-only. Minting is idempotent, so
// re-running the one-liner on a second machine is safe on the manual path.
/** The connect surface for an own-harness assessment: install the hook, watch events arrive. */
export function OwnHarnessSection({
  assessmentId,
  activity,
}: OwnHarnessSectionProps) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <Terminal aria-hidden />
          {activity.captureSettingsSha === null
            ? "Connect your harness"
            : "Your harness"}
        </h2>
        {activity.captureSettingsSha === null ? (
          <ManualConnect assessmentId={assessmentId} activity={activity} />
        ) : (
          <CommittedCaptureStatus
            assessmentId={assessmentId}
            activity={activity}
            captureSettingsSha={activity.captureSettingsSha}
          />
        )}
      </CardContent>
    </Card>
  );
}
