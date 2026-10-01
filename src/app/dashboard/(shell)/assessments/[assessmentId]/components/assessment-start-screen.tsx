"use client";

import {
  ArrowRight,
  ClockCountdown,
  GithubLogo,
  Warning,
} from "@phosphor-icons/react";
import { addMinutes } from "date-fns";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { RecordingSetupScreen } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/recording-setup-screen";
import { SimulationPreflight } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/simulation-preflight";
import { useAssessmentRecordingSession } from "@/hooks/use-assessment-recording-session";
import { useCandidateAssessmentActions } from "@/hooks/use-candidate-assessment-actions";
import { AI_KEY_PROVIDER_LABELS } from "@/lib/constants/ai-keys";
import { ASSESSMENT_ENVIRONMENT_CANDIDATE_LABELS } from "@/lib/constants/assessments";
import { SIMULATION_CALL_ESSENTIALS } from "@/lib/constants/simulations";
import type { AiKeyProvider } from "@/lib/enums/ai-keys";
import { RecordingSetupMode } from "@/lib/enums/assessment-recordings";
import {
  type AssessmentEnvironment,
  AssessmentKind,
  AssessmentStartEligibility,
  AssessmentStatus,
  DashboardAudience,
} from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { describeAssessmentHeaderStatus } from "@/lib/helpers/assessments/describe-assessment-header-status";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { AssessmentRepositoryView } from "@/lib/types/assessments";
import type { CandidateSimulationExercise } from "@/lib/types/simulations";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shadcn-components/alert-dialog";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { AlertBanner } from "@/shared-components/alert-banner";
import { AssessmentRepositoryLink } from "@/shared-components/assessment-repository-link";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { StatusDot } from "@/shared-components/status-dot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** What starting a code assessment shows: where the work happens and the repository. */
type CodeStartDetails = {
  kind: AssessmentKind.Code;
  environment: AssessmentEnvironment;
  aiKeyProviders: AiKeyProvider[];
  repository: AssessmentRepositoryView | null;
};

/** What starting a simulation shows: the call it leads to. */
type SimulationStartDetails = {
  kind: AssessmentKind.Simulation;
  simulation: CandidateSimulationExercise;
};

type AssessmentStartDetails = CodeStartDetails | SimulationStartDetails;

type AssessmentStartScreenProps = {
  assessmentId: string;
  workspaceName: string;
  briefTitle: string;
  isOverdue: boolean;
  timeLimitMinutes: number;
  startBy: Date | null;
  displayTimeZone: string;
  startEligibility: AssessmentStartEligibility;
  start: AssessmentStartDetails;
};

type StartFactsProps = {
  timeLimitMinutes: number;
  startBy: Date | null;
  displayTimeZone: string;
  start: AssessmentStartDetails;
};

type CodeStartFactsProps = {
  environment: AssessmentEnvironment;
  aiKeyProviders: AiKeyProvider[];
};

type CodeStartRulesProps = {
  defaultBranch: string | null;
};

type SimulationStartFactsProps = {
  maxCallMinutes: number;
};

type GithubInviteGateProps = {
  assessmentId: string;
  repository: AssessmentRepositoryView | null;
};

type StartConfirmDialogProps = {
  assessmentId: string;
  timeLimitMinutes: number;
  displayTimeZone: string;
  isStartable: boolean;
};

type StartFooterProps = {
  summary: ReactNode;
  action: ReactNode;
};

type StartWindowClosedNoticeProps = {
  startBy: Date | null;
  displayTimeZone: string;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CodeStartFacts({ environment, aiKeyProviders }: CodeStartFactsProps) {
  return (
    <>
      <dt className="text-muted-foreground">Where you work</dt>
      <dd>{ASSESSMENT_ENVIRONMENT_CANDIDATE_LABELS[environment]}</dd>
      {aiKeyProviders.length === 0 ? null : (
        <>
          <dt className="text-muted-foreground">AI key</dt>
          <dd>
            Provided for{" "}
            {aiKeyProviders
              .map((provider) => AI_KEY_PROVIDER_LABELS[provider])
              .join(", ")}{" "}
            once you start
          </dd>
        </>
      )}
    </>
  );
}

function CodeStartRules({ defaultBranch }: CodeStartRulesProps) {
  return (
    <>
      <li>
        When time runs out, your last pushed commit on{" "}
        <code className="font-mono text-xs">
          {defaultBranch ?? "the default branch"}
        </code>{" "}
        is your submission.
      </li>
      <li>You can read the starter code now. You can push once you start.</li>
    </>
  );
}

function SimulationStartFacts({ maxCallMinutes }: SimulationStartFactsProps) {
  return (
    <>
      <dt className="text-muted-foreground">The call</dt>
      <dd>Up to {pluralize(maxCallMinutes, "minute")} with an AI caller</dd>
      <dt className="text-muted-foreground">How it&apos;s judged</dt>
      <dd className="first-letter:uppercase">
        {SIMULATION_CALL_ESSENTIALS.join(" · ")}
      </dd>
    </>
  );
}

function SimulationStartRules() {
  return (
    <>
      <li>
        Your case notes open when you start. Read them, then answer when the
        phone rings.
      </li>
      <li>
        If you haven&apos;t answered in time to finish the call, it connects on
        its own.
      </li>
      <li>When the call ends, your assessment is done.</li>
    </>
  );
}

function StartFacts({
  timeLimitMinutes,
  startBy,
  displayTimeZone,
  start,
}: StartFactsProps) {
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-sm">
        <dt className="text-muted-foreground">Time limit</dt>
        <dd>
          {pluralize(timeLimitMinutes, "minute")}, from when you press Start
        </dd>
        {startBy === null ? null : (
          <>
            <dt className="text-muted-foreground">Start by</dt>
            <dd className="font-mono text-xs tabular-nums">
              {formatDateTime({ value: startBy, timeZone: displayTimeZone })}
            </dd>
          </>
        )}
        {start.kind === AssessmentKind.Code ? (
          <CodeStartFacts
            environment={start.environment}
            aiKeyProviders={start.aiKeyProviders}
          />
        ) : (
          <SimulationStartFacts
            maxCallMinutes={start.simulation.maxCallMinutes}
          />
        )}
      </dl>
      <ul className="text-muted-foreground flex list-disc flex-col gap-1 pl-5 text-sm text-pretty">
        <li>The clock can&apos;t be paused or restarted once you start.</li>
        {start.kind === AssessmentKind.Code ? (
          <CodeStartRules
            defaultBranch={start.repository?.defaultBranch ?? null}
          />
        ) : (
          <SimulationStartRules />
        )}
      </ul>
    </div>
  );
}

// The `member` webhook normally flips this gate on its own; the button asks
// GitHub directly for when that delivery is slow or lost.
function GithubInviteGate({ assessmentId, repository }: GithubInviteGateProps) {
  const router = useRouter();
  const { confirmGithubInvite } = useCandidateAssessmentActions();
  const [isChecking, setIsChecking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleConfirmInvite() {
    setIsChecking(true);
    setNotice(null);
    const result = await confirmGithubInvite({ assessmentId });
    setIsChecking(false);
    if (!result.ok) {
      setNotice(result.error.message);
      return;
    }
    if (!result.data) {
      setNotice("GitHub doesn't list you as a collaborator yet");
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <AlertBanner
        tone={StatusTone.Amber}
        icon={GithubLogo}
        action={
          <Button
            variant="outline"
            size="sm"
            className="cursor-pointer"
            disabled={isChecking}
            onClick={handleConfirmInvite}
          >
            {isChecking ? "Checking…" : "I've accepted it"}
          </Button>
        }
      >
        Accept the GitHub invite first.{" "}
        {repository === null ? null : (
          <a
            href={`${repository.htmlUrl}/invitations`}
            target="_blank"
            rel="noreferrer"
            className="cursor-pointer font-medium underline underline-offset-4"
          >
            Open the invitation
          </a>
        )}
      </AlertBanner>
      {notice === null ? null : (
        <p className="text-muted-foreground text-sm">{notice}</p>
      )}
    </div>
  );
}

// Controlled so a failed Start keeps the dialog open with its error; the refresh
// on failure moves the page to a closed window if that is why it failed.
function StartConfirmDialog({
  assessmentId,
  timeLimitMinutes,
  displayTimeZone,
  isStartable,
}: StartConfirmDialogProps) {
  const router = useRouter();
  const { startTimed } = useCandidateAssessmentActions();
  const [isOpen, setIsOpen] = useState(false);
  const [estimatedDueAt, setEstimatedDueAt] = useState<Date | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function handleOpen() {
    setEstimatedDueAt(addMinutes(new Date(), timeLimitMinutes));
    setErrorMessage(null);
    setIsOpen(true);
  }

  async function handleStart() {
    setIsStarting(true);
    setErrorMessage(null);
    const result = await startTimed({ assessmentId });
    if (!result.ok) {
      setIsStarting(false);
      setErrorMessage(result.error.message);
    }
    router.refresh();
  }

  return (
    <>
      <PrimaryCtaButton
        className="w-fit cursor-pointer"
        disabled={!isStartable}
        onClick={handleOpen}
      >
        <ClockCountdown />
        Start the {timeLimitMinutes}-minute clock
      </PrimaryCtaButton>
      <AlertDialog
        open={isOpen}
        onOpenChange={(open: boolean) => {
          if (!isStarting) setIsOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Start now?</AlertDialogTitle>
            <AlertDialogDescription>
              You&apos;ll have {pluralize(timeLimitMinutes, "minute")}
              {estimatedDueAt === null
                ? ""
                : `, until about ${formatDateTime({ value: estimatedDueAt, timeZone: displayTimeZone })}`}
              . The clock can&apos;t be paused.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {errorMessage === null ? null : (
            <Alert variant="destructive">
              <Warning />
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel className="cursor-pointer" disabled={isStarting}>
              Not yet
            </AlertDialogCancel>
            <PrimaryCtaButton
              className="cursor-pointer"
              disabled={isStarting}
              onClick={handleStart}
            >
              {isStarting ? "Starting…" : "Start now"}
            </PrimaryCtaButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function StartWindowClosedNotice({
  startBy,
  displayTimeZone,
}: StartWindowClosedNoticeProps) {
  return (
    <AlertBanner tone={StatusTone.Gray} icon={ClockCountdown}>
      {startBy === null
        ? "The window to start has closed."
        : `The window to start closed at ${formatDateTime({ value: startBy, timeZone: displayTimeZone })}.`}
    </AlertBanner>
  );
}

// The shell's StickyActionFooter cancels app-card padding the full-screen frame
// doesn't have, so this bar sizes itself to the column instead.
function StartFooter({ summary, action }: StartFooterProps) {
  return (
    <div className="bg-background/85 border-border sticky bottom-0 z-10 mt-4 flex flex-col gap-3 border-t py-4 backdrop-blur sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">{summary}</div>
      <div className="flex shrink-0 items-center justify-end gap-2">
        {action}
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Start is irreversible and the server's stamps are the truth, so it shows a
// pending state rather than an optimistic one.
/** The screen a timed assessment waits on: its facts, the GitHub gate, and Start. */
export function AssessmentStartScreen({
  assessmentId,
  workspaceName,
  briefTitle,
  isOverdue,
  timeLimitMinutes,
  startBy,
  displayTimeZone,
  startEligibility,
  start,
}: AssessmentStartScreenProps) {
  const recorder = useAssessmentRecordingSession();
  const [isSetupOpen, setIsSetupOpen] = useState(false);
  const repository =
    start.kind === AssessmentKind.Code ? start.repository : null;
  // The server reads no live take until Start begins one, so a recorded attempt
  // is startable here and the setup screen gates the take itself.
  const isStartable =
    startEligibility === AssessmentStartEligibility.Eligible ||
    startEligibility === AssessmentStartEligibility.RecordingNotLive;

  const startSummary =
    startEligibility === AssessmentStartEligibility.AwaitingGithubInvite
      ? "Accept the GitHub invite to unlock Start."
      : start.kind === AssessmentKind.Simulation
        ? "Next, you'll share your screen and camera and check your microphone and speakers."
        : recorder !== null
          ? "Next, you'll share your screen and microphone."
          : `The ${timeLimitMinutes}-minute clock starts when you confirm.`;

  return (
    <div data-layout="fill" className="flex w-full flex-1 flex-col gap-6">
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground text-xs">{workspaceName}</span>
        <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">
          {briefTitle}
        </h1>
        <div className="text-muted-foreground text-sm">
          <StatusDot
            {...describeAssessmentHeaderStatus({
              status: AssessmentStatus.Ready,
              isOverdue,
              audience: DashboardAudience.Candidate,
            })}
          />
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-6">
        <Card>
          <CardContent>
            <StartFacts
              timeLimitMinutes={timeLimitMinutes}
              startBy={startBy}
              displayTimeZone={displayTimeZone}
              start={start}
            />
          </CardContent>
        </Card>

        {repository === null ? null : (
          <Card>
            <CardContent className="flex flex-col gap-3">
              <h2 className="text-sm font-medium">Your repository</h2>
              <AssessmentRepositoryLink repository={repository} />
            </CardContent>
          </Card>
        )}

        {startEligibility ===
        AssessmentStartEligibility.AwaitingGithubInvite ? (
          <GithubInviteGate
            assessmentId={assessmentId}
            repository={repository}
          />
        ) : null}

        {startEligibility === AssessmentStartEligibility.StartWindowClosed ? (
          <StartWindowClosedNotice
            startBy={startBy}
            displayTimeZone={displayTimeZone}
          />
        ) : null}
      </div>

      {startEligibility ===
      AssessmentStartEligibility.StartWindowClosed ? null : (
        <StartFooter
          summary={
            <p className="text-muted-foreground text-sm text-pretty">
              {startSummary}
            </p>
          }
          action={
            start.kind === AssessmentKind.Simulation ? (
              <PrimaryCtaButton
                className="cursor-pointer"
                disabled={!isStartable}
                onClick={() => setIsSetupOpen(true)}
              >
                Set up the call
                <ArrowRight />
              </PrimaryCtaButton>
            ) : recorder !== null ? (
              <PrimaryCtaButton
                className="cursor-pointer"
                disabled={!isStartable}
                onClick={() => setIsSetupOpen(true)}
              >
                Start assessment
                <ArrowRight />
              </PrimaryCtaButton>
            ) : (
              <StartConfirmDialog
                assessmentId={assessmentId}
                timeLimitMinutes={timeLimitMinutes}
                displayTimeZone={displayTimeZone}
                isStartable={isStartable}
              />
            )
          }
        />
      )}

      {start.kind === AssessmentKind.Simulation &&
      isSetupOpen &&
      isStartable ? (
        <SimulationPreflight
          mode={RecordingSetupMode.Start}
          assessmentId={assessmentId}
          timeLimitMinutes={timeLimitMinutes}
          callerVoice={start.simulation.callerVoice}
          onBack={() => setIsSetupOpen(false)}
        />
      ) : null}

      {start.kind === AssessmentKind.Code &&
      recorder !== null &&
      isSetupOpen &&
      isStartable ? (
        <RecordingSetupScreen
          mode={RecordingSetupMode.Start}
          assessmentId={assessmentId}
          timeLimitMinutes={timeLimitMinutes}
          onBack={() => setIsSetupOpen(false)}
        />
      ) : null}
    </div>
  );
}
