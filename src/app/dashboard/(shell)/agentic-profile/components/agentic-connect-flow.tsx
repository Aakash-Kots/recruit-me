"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowClockwise, Check, Plugs } from "@phosphor-icons/react";
import { createAgenticConnectCommand } from "@/app/dashboard/actions";
import { AgenticSecureTransfer } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-secure-transfer";
import { useCountdown } from "@/hooks/use-countdown";
import { AGENTIC_CONNECT_POLL_INTERVAL_MS } from "@/lib/constants/agentic-profile";
import { cn } from "@/lib/helpers/common/cn";
import { formatCountdown } from "@/lib/helpers/common/format-countdown";
import { Button } from "@/shadcn-components/button";
import { Checkbox } from "@/shadcn-components/checkbox";
import { Label } from "@/shadcn-components/label";
import { CopyableCommand } from "@/shared-components/copyable-command";
import { LiveDot } from "@/shared-components/live-dot";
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

type StepIndicatorProps = {
  currentIndex: number;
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

type LiveCommandProps = {
  command: string;
  remainingSeconds: number;
};

type ExpiredCommandProps = {
  isMinting: boolean;
  onRegenerate: () => void;
};

type MintErrorProps = {
  message: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STEP_LABELS = [
  "Review what's shared",
  "Get your command",
  "Run it on your machine",
];

const CONSENT_STEP_INDEX = 0;

const COMMAND_STEP_INDEX = 1;

const RUN_STEP_INDEX = 2;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function StepIndicator({ currentIndex }: StepIndicatorProps) {
  return (
    <ol className="flex items-center gap-2">
      {STEP_LABELS.map((label, index) => {
        const isDone = index < currentIndex;
        const isCurrent = index === currentIndex;
        return (
          <li
            key={label}
            aria-current={isCurrent ? "step" : undefined}
            className="flex min-w-0 flex-1 items-center gap-2 last:flex-none"
          >
            <span
              className={cn(
                "flex size-5 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums",
                isDone && "bg-primary border-primary text-primary-foreground",
                isCurrent && "border-primary text-foreground",
                !isDone && !isCurrent && "text-muted-foreground border-border",
              )}
            >
              {isDone ? (
                <Check aria-hidden weight="bold" className="size-3" />
              ) : (
                index + 1
              )}
            </span>
            <span
              className={cn(
                "truncate text-xs",
                isCurrent
                  ? "text-foreground font-medium"
                  : "text-muted-foreground",
              )}
            >
              {label}
            </span>
            {index < STEP_LABELS.length - 1 ? (
              <span aria-hidden className="bg-border h-px min-w-4 flex-1" />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function ConsentStep({ isMinting, onGenerate }: ConsentStepProps) {
  const checkboxId = useId();
  const [isConsented, setIsConsented] = useState(false);

  return (
    <div className="flex flex-col gap-8">
      <AgenticSecureTransfer />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
          className="w-fit shrink-0 cursor-pointer"
          disabled={!isConsented || isMinting}
          onClick={onGenerate}
        >
          <Plugs aria-hidden />
          {isMinting ? "Generating…" : "Generate command"}
        </PrimaryCtaButton>
      </div>
    </div>
  );
}

function LiveCommand({ command, remainingSeconds }: LiveCommandProps) {
  return (
    <div className="flex flex-col gap-4">
      <CopyableCommand label="Connect command" command={command} />
      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs">
        <span>
          Run it in a terminal on the machine where you use Claude Code.
        </span>
        <span className="tabular-nums">
          Expires in {formatCountdown(remainingSeconds)}
        </span>
      </div>
      <div className="bg-muted/50 flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm">
        <LiveDot />
        Waiting for your machine to connect…
      </div>
    </div>
  );
}

function ExpiredCommand({ isMinting, onRegenerate }: ExpiredCommandProps) {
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

// A refresh brings the new machine in as a server prop, which moves the page on
// without the candidate reloading; it stops once the command can't be used.
function CommandStep({
  command,
  expiresInSeconds,
  isMinting,
  onRegenerate,
}: CommandStepProps) {
  const router = useRouter();
  const { remainingSeconds } = useCountdown({
    durationSeconds: expiresInSeconds,
  });
  const isLive = remainingSeconds > 0;

  // The external system is the server, which the machine reports to.
  useEffect(() => {
    if (!isLive) return;
    const interval = setInterval(
      () => router.refresh(),
      AGENTIC_CONNECT_POLL_INTERVAL_MS,
    );
    return () => clearInterval(interval);
  }, [isLive, router]);

  return (
    <div className="flex flex-col gap-8">
      <StepIndicator
        currentIndex={isLive ? RUN_STEP_INDEX : COMMAND_STEP_INDEX}
      />
      {isLive ? (
        <LiveCommand command={command} remainingSeconds={remainingSeconds} />
      ) : (
        <ExpiredCommand isMinting={isMinting} onRegenerate={onRegenerate} />
      )}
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
/** Consent, then a single-use connect command that waits for the machine until it expires. */
export function AgenticConnectFlow() {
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
    <div className="flex flex-col gap-3">
      {state.step === ConnectStep.Consent ? (
        <div className="flex flex-col gap-8">
          <StepIndicator currentIndex={CONSENT_STEP_INDEX} />
          <ConsentStep isMinting={isMinting} onGenerate={handleGenerate} />
        </div>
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
  );
}
