"use client";

import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeSlash,
  GithubLogo,
  Headset,
  type Icon,
  RecordIcon,
  VideoCamera,
  Warning,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, type RefObject, useId, useRef, useState } from "react";
import { useCandidateAssessmentActions } from "@/hooks/use-candidate-assessment-actions";
import { AI_KEY_PROVIDER_LABELS } from "@/lib/constants/ai-keys";
import {
  ASSESSMENT_CONNECTED_TOOLS_NOTICE,
  ASSESSMENT_ENVIRONMENT_CANDIDATE_LABELS,
} from "@/lib/constants/assessments";
import { SIMULATION_CONSENT_CHECKBOX_LABEL } from "@/lib/constants/simulations";
import type { AiKeyProvider } from "@/lib/enums/ai-keys";
import {
  type AssessmentEnvironment,
  AssessmentInvitationStep,
  AssessmentKind,
} from "@/lib/enums/assessments";
import { AppRoute } from "@/lib/enums/routes";
import { describeStartWindow } from "@/lib/helpers/assessments/describe-timed-format";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { PinnedFollowUpSummary } from "@/lib/types/assessment-follow-ups";
import type { AssessmentRecordingConsent } from "@/lib/types/assessment-recordings";
import type {
  AssessmentVisibilityDisclosure,
  DescribeTimedFormatInput,
} from "@/lib/types/assessments";
import type {
  SimulationCallRecordingConsent,
  SimulationDisclosure,
} from "@/lib/types/simulations";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { Card } from "@/shadcn-components/card";
import { Checkbox } from "@/shadcn-components/checkbox";
import { Label } from "@/shadcn-components/label";
import { Separator } from "@/shadcn-components/separator";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { ProgressStepper } from "@/shared-components/progress-stepper";
import { ScrollMoreHint } from "@/shared-components/scroll-more-hint";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The recorded follow-up a submission opens, with what it will record. */
type InvitationFollowUp = {
  pinnedFollowUp: PinnedFollowUpSummary;
  disclosure: AssessmentVisibilityDisclosure;
};

/** What a coding task's invitation asks the candidate to weigh and agree to. */
type CodeInvitationTerms = {
  kind: AssessmentKind.Code;
  expectedHours: number;
  deadlineDays: number;
  /** The timed terms, or null for a take-home whose budget is hours and days. */
  timedFormat: DescribeTimedFormatInput | null;
  /** A pinned due date, set by the sender rather than derived at acceptance. */
  dueAt: Date | null;
  /** Whether the candidate has a GitHub account they can be invited with. */
  hasLinkedGithub: boolean;
  /** Where the work happens, so the summary names the tooling it needs. */
  environment: AssessmentEnvironment;
  /** The providers the workspace pays for model calls on; empty when it pays for none. */
  aiKeyProviders: AiKeyProvider[];
  /** The brief prose and what will be checked, rendered on the server so the parser stays off the client. */
  briefBody: ReactNode;
  /** What the workspace will and will not see of the work. */
  disclosure: AssessmentVisibilityDisclosure;
  /** What recording the screen means, or null when the attempt does not record. */
  recordingConsent: AssessmentRecordingConsent | null;
  /** The recorded follow-up a submission opens, or null when none is pinned. */
  followUp: InvitationFollowUp | null;
};

// No case notes here: the candidate reads them only once the clock is running.
/** What a job simulation's invitation asks the candidate to weigh and agree to. */
type SimulationInvitationTerms = {
  kind: AssessmentKind.Simulation;
  timedFormat: DescribeTimedFormatInput;
  maxCallMinutes: number;
  disclosure: SimulationDisclosure;
  recordingConsent: SimulationCallRecordingConsent;
};

type InvitationTerms = CodeInvitationTerms | SimulationInvitationTerms;

type AssessmentAcceptanceProps = {
  assessmentId: string;
  workspaceName: string;
  briefTitle: string;
  /** Null for a legacy assessment issued before invitations had an expiry. */
  invitationExpiresAt: Date | null;
  /** The zone the sender set deadlines in, so every render shows the same wall clock. */
  displayTimeZone: string;
  terms: InvitationTerms;
};

type InvitationBudget = {
  headline: string;
  detail: string;
};

type InvitationSummaryCardProps = {
  terms: InvitationTerms;
  invitationExpiresAt: Date | null;
  displayTimeZone: string;
  isSubmitting: boolean;
  errorMessage: string | null;
  onContinue: () => void;
  onDecline: () => void;
};

type CodeInvitationFactsProps = {
  terms: CodeInvitationTerms;
};

type SimulationInvitationFactsProps = {
  terms: SimulationInvitationTerms;
};

type SimulationInvitationOverviewProps = {
  timeLimitMinutes: number;
  maxCallMinutes: number;
};

type InvitationBriefStepProps = {
  workspaceName: string;
  briefTitle: string;
  briefBody: ReactNode;
  /** The sticky rail beside the brief. */
  summary: ReactNode;
  onContinue: () => void;
};

type ConsentCheckbox = {
  isChecked: boolean;
  onCheckedChange: (isChecked: boolean) => void;
  label: string;
};

type ConsentCardProps = {
  icon: Icon;
  title: string;
  /** A line under the title; null for none. */
  description: string | null;
  /** The acknowledgement this card asks for; null when another card's covers it. */
  consent: ConsentCheckbox | null;
  children: ReactNode;
};

type DisclosureColumnsProps = {
  disclosure: AssessmentVisibilityDisclosure;
};

type TermsFooterProps = {
  /** The end of the terms, which the scroll hint waits to see. */
  endRef: RefObject<Element | null>;
  /** True when Accept must wait for a GitHub account the repository can invite. */
  isGithubLinkRequired: boolean;
  agreedCount: number;
  requiredCount: number;
  isSubmitting: boolean;
  errorMessage: string | null;
  onBack: () => void;
  onAccept: () => void;
};

type CodeTermsCardsProps = {
  workspaceName: string;
  terms: CodeInvitationTerms;
  isAcknowledged: boolean;
  onAcknowledgedChange: (isChecked: boolean) => void;
  isRecordingAcknowledged: boolean;
  onRecordingAcknowledgedChange: (isChecked: boolean) => void;
};

type SimulationTermsCardProps = {
  terms: SimulationInvitationTerms;
  isAcknowledged: boolean;
  onAcknowledgedChange: (isChecked: boolean) => void;
};

type TermsListProps = {
  heading: string;
  lines: readonly string[];
};

type InvitationTermsStepProps = {
  /** The line under the heading, saying what the cards below cover. */
  description: string;
  cards: ReactNode;
  footer: ReactNode;
  /** Marks the end of the page, after the footer's resting place. */
  endRef: RefObject<HTMLDivElement | null>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INVITATION_STEPS = [
  { key: AssessmentInvitationStep.Brief, label: "Brief", hint: null },
  { key: AssessmentInvitationStep.Terms, label: "Terms", hint: null },
  { key: AssessmentInvitationStep.SetUp, label: "Set up", hint: null },
] as const;

// Set up follows Accept, which the server moves the page to; the stepper only
// ever walks the two steps before it.
const LAST_CLIENT_STEP_INDEX = 1;

const TIMED_BUDGET_DETAIL =
  "The clock starts when you press Start, not when you accept.";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The summary card's headline: the working time, and when its clock starts. */
function describeInvitationBudget(terms: InvitationTerms): InvitationBudget {
  switch (terms.kind) {
    case AssessmentKind.Code:
      return terms.timedFormat === null
        ? {
            headline: `~${pluralize(terms.expectedHours, "hour")} of work`,
            detail: `${pluralize(terms.deadlineDays, "day")} to submit once you accept.`,
          }
        : {
            headline: pluralize(terms.timedFormat.timeLimitMinutes, "minute"),
            detail: TIMED_BUDGET_DETAIL,
          };
    case AssessmentKind.Simulation:
      return {
        headline: pluralize(terms.timedFormat.timeLimitMinutes, "minute"),
        detail: TIMED_BUDGET_DETAIL,
      };
    default: {
      const unhandled: never = terms;
      throw new Error(
        `Unhandled assessment kind: ${JSON.stringify(unhandled)}`,
      );
    }
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CodeInvitationFacts({ terms }: CodeInvitationFactsProps) {
  const { environment, aiKeyProviders, recordingConsent, followUp } = terms;

  return (
    <>
      <dt className="text-muted-foreground">Work in</dt>
      <dd className="text-pretty">
        {ASSESSMENT_ENVIRONMENT_CANDIDATE_LABELS[environment]}
      </dd>
      {aiKeyProviders.length === 0 ? null : (
        <>
          <dt className="text-muted-foreground">AI key</dt>
          <dd className="text-pretty">
            Provided for{" "}
            {aiKeyProviders
              .map((provider) => AI_KEY_PROVIDER_LABELS[provider])
              .join(", ")}
          </dd>
        </>
      )}
      {recordingConsent === null ? null : (
        <>
          <dt className="text-muted-foreground">Recorded</dt>
          <dd>Screen and microphone</dd>
        </>
      )}
      {followUp === null ? null : (
        <>
          <dt className="text-muted-foreground">Follow-up</dt>
          <dd className="text-pretty">
            {pluralize(followUp.pinnedFollowUp.questionCount, "question")},
            about {followUp.pinnedFollowUp.totalSuggestedMinutes} minutes
          </dd>
        </>
      )}
    </>
  );
}

function SimulationInvitationFacts({ terms }: SimulationInvitationFactsProps) {
  return (
    <>
      <dt className="text-muted-foreground">Call</dt>
      <dd className="text-pretty">
        Up to {pluralize(terms.maxCallMinutes, "minute")} with an AI caller
      </dd>
      <dt className="text-muted-foreground">Recorded</dt>
      <dd>Screen, camera and call audio</dd>
    </>
  );
}

// The case notes stay hidden until Start, so the brief explains the shape of
// the call rather than the call itself.
function SimulationInvitationOverview({
  timeLimitMinutes,
  maxCallMinutes,
}: SimulationInvitationOverviewProps) {
  const steps = [
    `Press Start when you're ready. The ${timeLimitMinutes}-minute clock starts then and can't be paused.`,
    "Read your case notes: who you are, what the ticket shows, and what you can and can't offer.",
    `The phone rings. Answer when you're ready; the call lasts up to ${pluralize(maxCallMinutes, "minute")}.`,
    "Handle the caller as you would a real customer. The call ends when either of you hangs up.",
  ];

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-pretty">
        This is a job simulation: a live phone call with an AI playing a
        customer. Your notes stay open beside the call the whole time.
      </p>
      <div className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">How it works</h2>
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm">
          {steps.map((step) => (
            <li key={step} className="text-pretty">
              {step}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

// Every fact a candidate weighs before saying yes, beside the brief so the
// Continue button never scrolls out of view.
function InvitationSummaryCard({
  terms,
  invitationExpiresAt,
  displayTimeZone,
  isSubmitting,
  errorMessage,
  onContinue,
  onDecline,
}: InvitationSummaryCardProps) {
  const { timedFormat } = terms;
  const budget = describeInvitationBudget(terms);

  return (
    <Card className="gap-5 px-6">
      <div className="flex flex-col gap-1">
        <p className="text-2xl font-semibold tracking-tight tabular-nums">
          {budget.headline}
        </p>
        <p className="text-muted-foreground text-sm text-pretty">
          {budget.detail}
        </p>
      </div>

      <Separator />

      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
        {timedFormat === null ||
        timedFormat.startWindowHours === null ? null : (
          <>
            <dt className="text-muted-foreground">Start within</dt>
            <dd>
              {describeStartWindow(timedFormat.startWindowHours)} of accepting
            </dd>
          </>
        )}
        {terms.kind !== AssessmentKind.Code || terms.dueAt === null ? null : (
          <>
            <dt className="text-muted-foreground">Due</dt>
            <dd className="font-mono text-xs tabular-nums">
              {formatDateTime({
                value: terms.dueAt,
                timeZone: displayTimeZone,
              })}
            </dd>
          </>
        )}
        {invitationExpiresAt === null ? null : (
          <>
            <dt className="text-muted-foreground">Accept by</dt>
            <dd className="font-mono text-xs tabular-nums">
              {formatDateTime({
                value: invitationExpiresAt,
                timeZone: displayTimeZone,
              })}
            </dd>
          </>
        )}
        {terms.kind === AssessmentKind.Code ? (
          <CodeInvitationFacts terms={terms} />
        ) : (
          <SimulationInvitationFacts terms={terms} />
        )}
      </dl>

      <Separator />

      <div className="flex flex-col gap-2">
        <PrimaryCtaButton
          className="w-full cursor-pointer"
          onClick={onContinue}
        >
          Continue
          <ArrowRight aria-hidden />
        </PrimaryCtaButton>
        <Button
          variant="ghost"
          className="text-muted-foreground w-full cursor-pointer"
          disabled={isSubmitting}
          onClick={onDecline}
        >
          {isSubmitting ? "Declining…" : "Decline invitation"}
        </Button>
      </div>

      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      <p className="text-muted-foreground text-xs text-pretty">
        {terms.kind === AssessmentKind.Code
          ? "Using AI tools is expected. How you work with them counts, so be ready to explain the choices behind what you submit."
          : "The caller is an AI, and only what you say on the call is evaluated: never your voice, accent or tone."}
      </p>
    </Card>
  );
}

// Below `lg` the rail stacks under the brief, so a slim bar keeps Continue in reach.
function InvitationBriefStep({
  workspaceName,
  briefTitle,
  briefBody,
  summary,
  onContinue,
}: InvitationBriefStepProps) {
  return (
    <div className="grid flex-1 gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">{workspaceName}</span>
          <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight text-balance">
            {briefTitle}
          </h1>
        </div>
        {briefBody}
      </div>

      <aside className="flex flex-col lg:sticky lg:top-32 lg:self-start">
        {summary}
      </aside>

      <div className="bg-background/85 border-border sticky bottom-0 z-10 flex justify-end border-t py-4 backdrop-blur lg:hidden">
        <PrimaryCtaButton className="cursor-pointer" onClick={onContinue}>
          Continue
          <ArrowRight aria-hidden />
        </PrimaryCtaButton>
      </div>
    </div>
  );
}

// The acknowledgement sits inside the card it covers, so agreeing to a term and
// reading it happen in the same place.
function ConsentCard({
  icon: IconComponent,
  title,
  description,
  consent,
  children,
}: ConsentCardProps) {
  const checkboxId = useId();

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="flex flex-col gap-4 px-6 py-5">
        <div className="flex flex-col gap-1">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <IconComponent aria-hidden className="text-primary size-4.5" />
            {title}
          </h2>
          {description === null ? null : (
            <p className="text-muted-foreground text-sm text-pretty">
              {description}
            </p>
          )}
        </div>
        {children}
      </div>
      {consent === null ? null : (
        <div className="bg-muted/40 border-border flex items-start gap-3 border-t px-6 py-4">
          <Checkbox
            id={checkboxId}
            checked={consent.isChecked}
            onCheckedChange={(checked) =>
              consent.onCheckedChange(checked === true)
            }
            className="mt-0.5 cursor-pointer"
          />
          <Label
            htmlFor={checkboxId}
            className="cursor-pointer leading-snug font-normal text-pretty"
          >
            {consent.label}
          </Label>
        </div>
      )}
    </Card>
  );
}

// The same resolved lines the company reads while writing the brief, laid side
// by side so what is shared and what is not read as one comparison.
function DisclosureColumns({ disclosure }: DisclosureColumnsProps) {
  const columns = [
    { title: "Shared", icon: Eye, lines: disclosure.seen },
    { title: "Not shared", icon: EyeSlash, lines: disclosure.notSeen },
  ];

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {columns.map(({ title, icon: IconComponent, lines }) => (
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

// The shell's StickyActionFooter cancels app-card padding the full-screen frame
// doesn't have, so this bar sizes itself to the column instead.
function TermsFooter({
  endRef,
  isGithubLinkRequired,
  agreedCount,
  requiredCount,
  isSubmitting,
  errorMessage,
  onBack,
  onAccept,
}: TermsFooterProps) {
  return (
    <div className="bg-background/85 border-border sticky bottom-0 z-10 mt-4 flex flex-col gap-3 border-t py-4 backdrop-blur">
      <ScrollMoreHint endRef={endRef} />
      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}
      {isGithubLinkRequired ? (
        <Alert>
          <GithubLogo />
          <AlertDescription>
            Link a GitHub account before accepting, so the company can invite
            you to your private repository.
          </AlertDescription>
        </Alert>
      ) : null}
      <div className="flex items-center justify-between gap-3">
        <Button
          variant="ghost"
          className="cursor-pointer"
          disabled={isSubmitting}
          onClick={onBack}
        >
          <ArrowLeft aria-hidden />
          Back to brief
        </Button>
        <div className="flex items-center gap-4">
          {isGithubLinkRequired ? (
            <PrimaryCtaButton asChild className="cursor-pointer">
              <Link href={AppRoute.Github}>
                <GithubLogo aria-hidden />
                Link GitHub
              </Link>
            </PrimaryCtaButton>
          ) : (
            <>
              <span className="text-muted-foreground hidden text-sm tabular-nums sm:inline">
                {agreedCount} of {requiredCount} agreed
              </span>
              <PrimaryCtaButton
                className="cursor-pointer"
                disabled={agreedCount < requiredCount || isSubmitting}
                onClick={onAccept}
              >
                {isSubmitting ? "Accepting…" : "Accept invitation"}
                <ArrowRight aria-hidden />
              </PrimaryCtaButton>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function CodeTermsCards({
  workspaceName,
  terms,
  isAcknowledged,
  onAcknowledgedChange,
  isRecordingAcknowledged,
  onRecordingAcknowledgedChange,
}: CodeTermsCardsProps) {
  const { disclosure, recordingConsent, followUp } = terms;

  return (
    <>
      <ConsentCard
        icon={Eye}
        title={`What ${workspaceName} will see`}
        description={null}
        consent={{
          isChecked: isAcknowledged,
          onCheckedChange: onAcknowledgedChange,
          label: `I understand what ${workspaceName} will and will not see of my work.`,
        }}
      >
        <DisclosureColumns disclosure={disclosure} />
      </ConsentCard>

      {recordingConsent === null ? null : (
        <ConsentCard
          icon={RecordIcon}
          title="Screen and microphone recording"
          description={null}
          consent={{
            isChecked: isRecordingAcknowledged,
            onCheckedChange: onRecordingAcknowledgedChange,
            label: `I agree to ${workspaceName} recording my entire screen and microphone from Start until my work is collected.`,
          }}
        >
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {recordingConsent.points.map((point) => (
              <li key={point} className="text-pretty">
                {point}
              </li>
            ))}
          </ul>
        </ConsentCard>
      )}

      {/* The visibility acknowledgement covers the follow-up, which asks for its
          own consent when it opens. */}
      {followUp === null ? null : (
        <ConsentCard
          icon={VideoCamera}
          title="After you submit: a recorded follow-up"
          description={`${pluralize(followUp.pinnedFollowUp.questionCount, "question")} · about ${followUp.pinnedFollowUp.totalSuggestedMinutes} minutes · begin within ${describeStartWindow(followUp.pinnedFollowUp.windowHours)}`}
          consent={null}
        >
          <DisclosureColumns disclosure={followUp.disclosure} />
        </ConsentCard>
      )}

      <p className="text-muted-foreground text-sm text-pretty">
        {ASSESSMENT_CONNECTED_TOOLS_NOTICE}
      </p>
    </>
  );
}

function TermsList({ heading, lines }: TermsListProps) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-muted-foreground text-xs font-medium">
        {heading}
      </span>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
        {lines.map((line) => (
          <li key={line} className="text-pretty">
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}

// One box covers the AI caller, the recording and the evaluation: the call is a
// single thing to agree to, and it can't happen without any one of them.
function SimulationTermsCard({
  terms,
  isAcknowledged,
  onAcknowledgedChange,
}: SimulationTermsCardProps) {
  return (
    <ConsentCard
      icon={Headset}
      title="The call"
      description="A live call with an AI caller, recorded, transcribed and evaluated."
      consent={{
        isChecked: isAcknowledged,
        onCheckedChange: onAcknowledgedChange,
        label: SIMULATION_CONSENT_CHECKBOX_LABEL,
      }}
    >
      <DisclosureColumns disclosure={terms.disclosure} />
      <TermsList heading="How it works" lines={terms.disclosure.howItWorks} />
      <TermsList
        heading="The recording"
        lines={terms.recordingConsent.points}
      />
    </ConsentCard>
  );
}

function InvitationTermsStep({
  description,
  cards,
  footer,
  endRef,
}: InvitationTermsStepProps) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">
          Before you accept
        </h1>
        <p className="text-muted-foreground text-sm text-pretty">
          {description}
        </p>
      </div>

      {cards}

      {footer}
      <div ref={endRef} aria-hidden />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The acknowledgements gate Accept rather than living only in the schema, so the
// candidate cannot agree to the visibility or recording terms without having
// seen them. They live here so stepping back to the brief keeps them ticked.
/** The invitation: the brief, then the terms to accept, walked as steps. */
export function AssessmentAcceptance({
  assessmentId,
  workspaceName,
  briefTitle,
  invitationExpiresAt,
  displayTimeZone,
  terms,
}: AssessmentAcceptanceProps) {
  const router = useRouter();
  const { acceptInvitation, declineInvitation } =
    useCandidateAssessmentActions();
  const rootRef = useRef<HTMLDivElement>(null);
  const termsEndRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(AssessmentInvitationStep.Brief);
  const [isAcknowledged, setIsAcknowledged] = useState(false);
  const [isRecordingAcknowledged, setIsRecordingAcknowledged] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isCode = terms.kind === AssessmentKind.Code;
  const stepIndex = INVITATION_STEPS.findIndex((item) => item.key === step);
  const requiredCount = isCode && terms.recordingConsent !== null ? 2 : 1;
  const agreedCount =
    Number(isAcknowledged) +
    Number(
      isCode && terms.recordingConsent !== null && isRecordingAcknowledged,
    );

  function goToStep(index: number) {
    const target = INVITATION_STEPS[Math.min(index, LAST_CLIENT_STEP_INDEX)];
    if (target === undefined) return;
    setStep(target.key);
    rootRef.current?.scrollIntoView({ block: "start" });
  }

  async function handleAccept() {
    setIsSubmitting(true);
    setErrorMessage(null);
    const result = await acceptInvitation({
      assessmentId,
      acknowledgedDisclosure: true,
      // A simulation's one box covers the call recording too.
      acknowledgedRecording: isCode ? isRecordingAcknowledged : isAcknowledged,
    });
    if (!result.ok) {
      setIsSubmitting(false);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  async function handleDecline() {
    setIsSubmitting(true);
    setErrorMessage(null);
    const result = await declineInvitation({ assessmentId });
    if (!result.ok) {
      setIsSubmitting(false);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div
      ref={rootRef}
      className="flex w-full flex-1 scroll-mt-17 flex-col gap-4"
    >
      {/* The fade below the bar lets content scrolling under it dissolve
          rather than cut off at a hard edge. */}
      <div className="bg-background after:from-background sticky top-0 z-20 py-4 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-8 after:bg-linear-to-b after:to-transparent">
        <ProgressStepper
          label="Invitation"
          items={INVITATION_STEPS}
          currentIndex={stepIndex}
          reachedIndex={LAST_CLIENT_STEP_INDEX}
          canGoForward={step === AssessmentInvitationStep.Brief}
          onSelect={goToStep}
        />
      </div>

      {step === AssessmentInvitationStep.Brief ? (
        <InvitationBriefStep
          workspaceName={workspaceName}
          briefTitle={briefTitle}
          briefBody={
            terms.kind === AssessmentKind.Code ? (
              terms.briefBody
            ) : (
              <SimulationInvitationOverview
                timeLimitMinutes={terms.timedFormat.timeLimitMinutes}
                maxCallMinutes={terms.maxCallMinutes}
              />
            )
          }
          onContinue={() => goToStep(LAST_CLIENT_STEP_INDEX)}
          summary={
            <InvitationSummaryCard
              terms={terms}
              invitationExpiresAt={invitationExpiresAt}
              displayTimeZone={displayTimeZone}
              isSubmitting={isSubmitting}
              errorMessage={errorMessage}
              onContinue={() => goToStep(LAST_CLIENT_STEP_INDEX)}
              onDecline={handleDecline}
            />
          }
        />
      ) : (
        <InvitationTermsStep
          description={
            terms.kind === AssessmentKind.Code
              ? `What ${workspaceName} will see of your work, and what it records.`
              : `What the call is, and what ${workspaceName} records of it.`
          }
          cards={
            terms.kind === AssessmentKind.Code ? (
              <CodeTermsCards
                workspaceName={workspaceName}
                terms={terms}
                isAcknowledged={isAcknowledged}
                onAcknowledgedChange={setIsAcknowledged}
                isRecordingAcknowledged={isRecordingAcknowledged}
                onRecordingAcknowledgedChange={setIsRecordingAcknowledged}
              />
            ) : (
              <SimulationTermsCard
                terms={terms}
                isAcknowledged={isAcknowledged}
                onAcknowledgedChange={setIsAcknowledged}
              />
            )
          }
          endRef={termsEndRef}
          footer={
            <TermsFooter
              endRef={termsEndRef}
              isGithubLinkRequired={
                terms.kind === AssessmentKind.Code && !terms.hasLinkedGithub
              }
              agreedCount={agreedCount}
              requiredCount={requiredCount}
              isSubmitting={isSubmitting}
              errorMessage={errorMessage}
              onBack={() => goToStep(0)}
              onAccept={handleAccept}
            />
          }
        />
      )}
    </div>
  );
}
