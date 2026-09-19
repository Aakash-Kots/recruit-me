"use client";

import {
  CheckCircle,
  CircleNotch,
  Copy,
  Plugs,
  PuzzlePiece,
  Terminal,
} from "@phosphor-icons/react";
import { useState } from "react";
import { mintHarnessPushToken } from "@/app/dashboard/actions";
import {
  HARNESS_EXTENSION_MARKETPLACE_URL,
  HARNESS_PROVIDER_ROUTE_SEGMENTS,
} from "@/lib/constants/harness";
import { AGENT_PROVIDER_LABELS } from "@/lib/constants/workbench";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import type { HarnessActivity, HarnessConnection } from "@/lib/types/harness";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OwnHarnessSectionProps = {
  assessmentId: string;
  activity: HarnessActivity;
};

type ConnectFlowProps = {
  assessmentId: string;
  provider: AgentProviderKind;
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
  return `bunx @recruit-me/harness connect ${connection.pushToken} --api ${connection.apiOrigin}`;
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
      <div className="text-muted-foreground flex items-center gap-2 text-xs">
        <CircleNotch className="animate-spin" aria-hidden />
        Waiting for the first activity from your harness…
      </div>
    </div>
  );
}

/** The token generator and, once minted, the install instructions. */
function ConnectFlow({ assessmentId, provider }: ConnectFlowProps) {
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

  if (connection !== null) {
    return <ConnectionInstructions connection={connection} provider={provider} />;
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        className="w-fit cursor-pointer"
        disabled={isMinting}
        onClick={handleGenerate}
      >
        <Plugs aria-hidden />
        {isMinting ? "Generating…" : "Generate connect command"}
      </Button>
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

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The first event flips the card from connect to connected; minting is
// idempotent, so re-running the one-liner on a second machine is safe.
/** The connect surface for an own-harness assessment: install the hook, watch events arrive. */
export function OwnHarnessSection({
  assessmentId,
  activity,
}: OwnHarnessSectionProps) {
  const [selectedProvider, setSelectedProvider] = useState<AgentProviderKind>(
    AgentProviderKind.ClaudeCode,
  );
  const isConnected = activity.eventCount > 0;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="flex items-center gap-2 text-sm font-medium">
            <Terminal aria-hidden />
            Connect your harness
          </h2>
          <p className="text-muted-foreground text-sm text-pretty">
            {PROVIDER_BLURBS[selectedProvider]}
          </p>
        </div>

        {isConnected ? (
          <ConnectedStatus activity={activity} />
        ) : (
          <>
            <ProviderPicker
              selectedProvider={selectedProvider}
              onSelect={setSelectedProvider}
            />
            <ConnectFlow assessmentId={assessmentId} provider={selectedProvider} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
