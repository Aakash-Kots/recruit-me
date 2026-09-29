"use client";

import { useId, useState } from "react";
import {
  ArrowClockwise,
  CheckCircle,
  Plugs,
  Warning,
  XCircle,
} from "@phosphor-icons/react";
import { createAgenticConnectCommand } from "@/app/dashboard/actions";
import { useCountdown } from "@/hooks/use-countdown";
import {
  AGENTIC_COLLECTED_ITEMS,
  AGENTIC_NEVER_COLLECTED_ITEMS,
} from "@/lib/constants/agentic-profile";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { formatCountdown } from "@/lib/helpers/common/format-countdown";
import { Button } from "@/shadcn-components/button";
import { Checkbox } from "@/shadcn-components/checkbox";
import { Label } from "@/shadcn-components/label";
import { CopyableCommand } from "@/shared-components/copyable-command";
import { ListBox, ListBoxHeader } from "@/shared-components/list-box";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

enum ConnectStep {
  Consent = "consent",
  Command = "command",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ConnectState =
  | { step: ConnectStep.Consent }
  | {
      step: ConnectStep.Command;
      command: string;
      expiresAt: number;
      /** Seconds left when the command arrived, which the countdown starts from. */
      expiresInSeconds: number;
    };

type ConsentStepProps = {
  isMinting: boolean;
  onGenerate: () => void;
};

type CommandStepProps = {
  command: string;
  expiresInSeconds: number;
  isMinting: boolean;
  onRegenerate: () => void;
};

type MintErrorProps = {
  message: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CONSENT_COLUMNS = [
  { title: "Collected", icon: CheckCircle, lines: AGENTIC_COLLECTED_ITEMS },
  {
    title: "Never leaves your machine",
    icon: XCircle,
    lines: AGENTIC_NEVER_COLLECTED_ITEMS,
  },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ConsentColumns() {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {CONSENT_COLUMNS.map(({ title, icon: IconComponent, lines }) => (
        <div key={title} className="flex flex-col gap-2">
          <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            <IconComponent aria-hidden className="size-3.5" />
            {title}
          </span>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {lines.map((line) => (
              <li key={line} className="text-pretty">
                {line}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function ConsentStep({ isMinting, onGenerate }: ConsentStepProps) {
  const checkboxId = useId();
  const [isConsented, setIsConsented] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <ConsentColumns />
      <p className="text-muted-foreground flex items-start gap-1.5 text-sm text-pretty">
        <Warning aria-hidden className="mt-0.5 size-4 shrink-0" />
        Shell commands can mention internal hostnames or URLs. Exclude any
        project you&apos;re not comfortable with.
      </p>
      <p className="text-muted-foreground text-sm text-pretty">
        A repository you open for the first time only sends its name, so you
        can choose here. Nothing from it uploads until you press Keep.
      </p>
      <div className="flex items-start gap-3">
        <Checkbox
          id={checkboxId}
          checked={isConsented}
          onCheckedChange={(checked) => setIsConsented(checked === true)}
          className="mt-0.5 cursor-pointer"
        />
        <Label
          htmlFor={checkboxId}
          className="cursor-pointer leading-snug font-normal text-pretty"
        >
          I understand and want to connect this machine
        </Label>
      </div>
      <PrimaryCtaButton
        type="button"
        className="w-fit cursor-pointer"
        disabled={!isConsented || isMinting}
        onClick={onGenerate}
      >
        <Plugs aria-hidden />
        {isMinting ? "Generating…" : "Generate command"}
      </PrimaryCtaButton>
    </div>
  );
}

function CommandStep({
  command,
  expiresInSeconds,
  isMinting,
  onRegenerate,
}: CommandStepProps) {
  const { remainingSeconds } = useCountdown({
    durationSeconds: expiresInSeconds,
  });

  if (remainingSeconds <= 0) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-muted-foreground text-sm">
          This command has expired. Generate a new one to connect a machine.
        </p>
        <Button
          type="button"
          variant="outline"
          className="w-fit cursor-pointer"
          disabled={isMinting}
          onClick={onRegenerate}
        >
          <ArrowClockwise aria-hidden />
          {isMinting ? "Generating…" : "Regenerate"}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <CopyableCommand label="Connect command" command={command} />
      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs">
        <span>
          Run it in a terminal on the machine where you use Claude Code.
        </span>
        <span className="tabular-nums">
          Expires in {formatCountdown(remainingSeconds)}
        </span>
      </div>
    </div>
  );
}

function MintError({ message }: MintErrorProps) {
  if (message === null) return null;
  return <span className="text-destructive text-xs">{message}</span>;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Not optimistic: there is nothing to show until the server hands back a token.
/** Consent, then a single-use connect command with a countdown to its expiry. */
export function AgenticConnectCard() {
  const [state, setState] = useState<ConnectState>({
    step: ConnectStep.Consent,
  });
  const [isMinting, setIsMinting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleGenerate() {
    setIsMinting(true);
    setErrorMessage(null);
    const result = await createAgenticConnectCommand({});
    setIsMinting(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }
    setState({
      step: ConnectStep.Command,
      command: result.data.command,
      expiresAt: result.data.expiresAt,
      expiresInSeconds: Math.floor((result.data.expiresAt - Date.now()) / 1000),
    });
  }

  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title="Connect a machine"
      />
      <div className="flex flex-col gap-3 p-4">
        {state.step === ConnectStep.Consent ? (
          <ConsentStep isMinting={isMinting} onGenerate={handleGenerate} />
        ) : (
          <CommandStep
            key={state.expiresAt}
            command={state.command}
            expiresInSeconds={state.expiresInSeconds}
            isMinting={isMinting}
            onRegenerate={handleGenerate}
          />
        )}
        <MintError message={errorMessage} />
      </div>
    </ListBox>
  );
}
