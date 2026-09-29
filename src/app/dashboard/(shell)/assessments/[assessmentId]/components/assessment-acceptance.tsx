"use client";

import { GithubLogo, Key, RecordIcon, Sparkle, Warning } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  acceptAssessmentInvitation,
  declineAssessmentInvitation,
} from "@/app/dashboard/actions";
import { AI_KEY_PROVIDER_LABELS } from "@/lib/constants/ai-keys";
import { ASSESSMENT_CONNECTED_TOOLS_NOTICE } from "@/lib/constants/assessments";
import type { AiKeyProvider } from "@/lib/enums/ai-keys";
import { AssessmentEnvironment } from "@/lib/enums/assessments";
import { AppRoute } from "@/lib/enums/routes";
import { describeTimedFormat } from "@/lib/helpers/assessments/describe-timed-format";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import type { AssessmentRecordingConsent } from "@/lib/types/assessment-recordings";
import type { DescribeTimedFormatInput } from "@/lib/types/assessments";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { Label } from "@/shadcn-components/label";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentAcceptanceProps = {
  assessmentId: string;
  workspaceName: string;
  briefTitle: string;
  expectedHours: number;
  deadlineDays: number;
  /** The timed terms, or null for a take-home whose budget is hours and days. */
  timedFormat: DescribeTimedFormatInput | null;
  /** Null for a legacy assessment issued before invitations had an expiry. */
  invitationExpiresAt: Date | null;
  /** A pinned due date, set by the sender rather than derived at acceptance. */
  dueAt: Date | null;
  /** The zone the sender set deadlines in, so every render shows the same wall clock. */
  displayTimeZone: string;
  /** Whether the candidate has a GitHub account they can be invited with. */
  hasLinkedGithub: boolean;
  /** Where the work happens, so the acceptance screen names the tooling it needs. */
  environment: AssessmentEnvironment;
  /** The providers the workspace pays for model calls on; empty when it pays for none. */
  aiKeyProviders: AiKeyProvider[];
  /** The brief prose, rendered on the server so the parser stays off the client. */
  briefBody: React.ReactNode;
  /** The resolved visibility disclosure, rendered on the server. */
  disclosure: React.ReactNode;
  /** What recording the screen means, or null when the attempt does not record. */
  recordingConsent: AssessmentRecordingConsent | null;
  /** The recorded follow-up a submission opens, or null when none is pinned. */
  followUpNotice: React.ReactNode | null;
};

type EnvironmentNoticeProps = {
  environment: AssessmentEnvironment;
};

type AiKeyNoticeProps = {
  workspaceName: string;
  aiKeyProviders: AiKeyProvider[];
};

type RecordingConsentNoticeProps = {
  consent: AssessmentRecordingConsent;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Each instrumented environment needs a different thing of the candidate before
// they start; a local assessment needs nothing said here.
/** The pre-start notice for the environment the assessment runs in. */
function EnvironmentNotice({ environment }: EnvironmentNoticeProps) {
  switch (environment) {
    case AssessmentEnvironment.Local:
      return null;
    case AssessmentEnvironment.Workbench:
      return (
        <Alert>
          <Sparkle />
          <AlertDescription>
            You will work in a browser workbench and connect your own Claude
            subscription to it. Without one you cannot start this assessment.
          </AlertDescription>
        </Alert>
      );
    case AssessmentEnvironment.OwnHarness:
      return (
        <Alert>
          <Sparkle />
          <AlertDescription>
            You will work in your own harness on your own machine. You install a
            small hook that reports your activity as you work; nothing runs on
            our side.
          </AlertDescription>
        </Alert>
      );
  }
}

/** Names the providers the workspace gives the candidate a paid key for. */
function AiKeyNotice({ workspaceName, aiKeyProviders }: AiKeyNoticeProps) {
  if (aiKeyProviders.length === 0) return null;

  return (
    <Alert>
      <Key />
      <AlertDescription>
        {workspaceName} provides an AI key for{" "}
        {aiKeyProviders.map((provider) => AI_KEY_PROVIDER_LABELS[provider]).join(", ")} once
        you start. It works until the deadline, within a spending budget.
      </AlertDescription>
    </Alert>
  );
}

/** What a recorded timed assessment captures and who sees it. */
function RecordingConsentNotice({ consent }: RecordingConsentNoticeProps) {
  return (
    <Alert>
      <RecordIcon />
      <AlertDescription className="flex flex-col gap-2">
        <span className="text-foreground font-medium">
          This assessment records your screen and microphone
        </span>
        <ul className="flex list-disc flex-col gap-1 pl-5">
          {consent.points.map((point) => (
            <li key={point} className="text-pretty">
              {point}
            </li>
          ))}
        </ul>
        <span className="text-pretty">{ASSESSMENT_CONNECTED_TOOLS_NOTICE}</span>
      </AlertDescription>
    </Alert>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The acknowledgements gate Accept rather than living only in the schema, so the
// candidate cannot agree to the visibility or recording terms without having
// seen them.
/** The invitation screen: brief, disclosure, and the accept/decline choice. */
export function AssessmentAcceptance({
  assessmentId,
  workspaceName,
  briefTitle,
  expectedHours,
  deadlineDays,
  timedFormat,
  invitationExpiresAt,
  dueAt,
  displayTimeZone,
  hasLinkedGithub,
  environment,
  aiKeyProviders,
  briefBody,
  disclosure,
  recordingConsent,
  followUpNotice,
}: AssessmentAcceptanceProps) {
  const router = useRouter();
  const [isAcknowledged, setIsAcknowledged] = useState(false);
  const [isRecordingAcknowledged, setIsRecordingAcknowledged] = useState(false);
  const canAccept =
    isAcknowledged && (recordingConsent === null || isRecordingAcknowledged);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleAccept() {
    setIsSubmitting(true);
    setErrorMessage(null);
    const result = await acceptAssessmentInvitation({
      assessmentId,
      acknowledgedDisclosure: true,
      acknowledgedRecording: isRecordingAcknowledged,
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
    const result = await declineAssessmentInvitation({ assessmentId });
    if (!result.ok) {
      setIsSubmitting(false);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground text-xs">{workspaceName}</span>
        <h1 className="text-2xl font-semibold tracking-tight">{briefTitle}</h1>
        <span className="text-muted-foreground font-mono text-xs">
          {timedFormat === null
            ? `~${expectedHours} hours of work · ${deadlineDays} days to submit`
            : describeTimedFormat(timedFormat)}
        </span>
        {invitationExpiresAt === null ? null : (
          <span className="text-muted-foreground font-mono text-xs">
            Invitation expires{" "}
            {formatDateTime({
              value: invitationExpiresAt,
              timeZone: displayTimeZone,
            })}
          </span>
        )}
        {dueAt === null ? null : (
          <span className="text-muted-foreground font-mono text-xs">
            Due {formatDateTime({ value: dueAt, timeZone: displayTimeZone })}
          </span>
        )}
      </div>

      {briefBody === null ? null : (
        <Card>
          <CardContent className="max-w-prose">{briefBody}</CardContent>
        </Card>
      )}

      <p className="text-muted-foreground text-sm text-pretty">
        Using AI tools is expected. How you work with them counts, so be ready
        to explain the choices behind what you submit.
      </p>

      {timedFormat === null ? null : (
        <p className="text-muted-foreground text-sm text-pretty">
          The clock starts when you press Start, not when you accept.
          You&apos;ll get read access to the repository first so you can look
          around.
        </p>
      )}

      {disclosure}

      {followUpNotice}

      <EnvironmentNotice environment={environment} />

      <AiKeyNotice workspaceName={workspaceName} aiKeyProviders={aiKeyProviders} />

      {recordingConsent === null ? null : (
        <RecordingConsentNotice consent={recordingConsent} />
      )}

      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      {hasLinkedGithub ? (
        <div className="flex flex-col gap-4">
          <Label className="flex cursor-pointer items-start gap-2.5 text-sm text-pretty">
            <input
              type="checkbox"
              checked={isAcknowledged}
              onChange={(event) => setIsAcknowledged(event.target.checked)}
              className="accent-primary mt-0.5 size-4 cursor-pointer"
            />
            I understand what {workspaceName} will and will not see of my work.
          </Label>

          {recordingConsent === null ? null : (
            <Label className="flex cursor-pointer items-start gap-2.5 text-sm text-pretty">
              <input
                type="checkbox"
                checked={isRecordingAcknowledged}
                onChange={(event) =>
                  setIsRecordingAcknowledged(event.target.checked)
                }
                className="accent-primary mt-0.5 size-4 cursor-pointer"
              />
              I agree to {workspaceName} recording my entire screen and
              microphone from Start until my work is collected.
            </Label>
          )}

          <div className="flex items-center gap-3">
            <PrimaryCtaButton
              type="button"
              className="cursor-pointer"
              disabled={!canAccept || isSubmitting}
              onClick={handleAccept}
            >
              {isSubmitting ? "Accepting…" : "Accept invitation"}
            </PrimaryCtaButton>
            <Button
              type="button"
              variant="outline"
              className="cursor-pointer"
              disabled={isSubmitting}
              onClick={handleDecline}
            >
              Decline
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <Alert>
            <GithubLogo />
            <AlertDescription>
              Link a GitHub account before accepting, so the company can invite
              you to your private repository.
            </AlertDescription>
          </Alert>

          <div className="flex items-center gap-3">
            <PrimaryCtaButton asChild className="cursor-pointer">
              <Link href={AppRoute.Github}>
                <GithubLogo aria-hidden />
                Link GitHub
              </Link>
            </PrimaryCtaButton>
            <Button
              type="button"
              variant="outline"
              className="cursor-pointer"
              disabled={isSubmitting}
              onClick={handleDecline}
            >
              Decline
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
