import { CheckCircle, Clock } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { FollowUpConsentForm } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/follow-up-consent-form";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { StatusTone } from "@/lib/enums/status";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildFollowUpRoute } from "@/lib/helpers/routes/build-candidate-assessment-route";
import type { AssessmentFollowUpSummary } from "@/lib/types/assessment-follow-ups";
import type { AssessmentVisibilityDisclosure as AssessmentVisibilityDisclosureEntry } from "@/lib/types/assessments";
import { Card, CardContent } from "@/shadcn-components/card";
import { AlertBanner } from "@/shared-components/alert-banner";
import { AssessmentVisibilityDisclosure } from "@/shared-components/assessment-visibility-disclosure";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpCardProps = {
  assessmentId: string;
  workspaceName: string;
  followUp: AssessmentFollowUpSummary;
  /** What the follow-up records, stamped at accept. */
  disclosure: AssessmentVisibilityDisclosureEntry;
  /** The zone the sender set deadlines in, so every render shows the same wall clock. */
  displayTimeZone: string;
};

type OpenFollowUpLinkProps = {
  assessmentId: string;
  label: string;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function OpenFollowUpLink({ assessmentId, label }: OpenFollowUpLinkProps) {
  return (
    <PrimaryCtaButton asChild className="w-fit cursor-pointer">
      <Link href={buildFollowUpRoute({ assessmentId })}>{label}</Link>
    </PrimaryCtaButton>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A candidate who already agreed goes straight back in; the checkbox is asked once.
/** The recorded follow-up a submission opened, in whichever state it is now. */
export function FollowUpCard({
  assessmentId,
  workspaceName,
  followUp,
  disclosure,
  displayTimeZone,
}: FollowUpCardProps) {
  switch (followUp.status) {
    case AssessmentFollowUpStatus.Pending:
      return (
        <Card>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h2 className="text-sm font-medium">Recorded follow-up</h2>
              <p className="text-muted-foreground text-sm text-pretty">
                {workspaceName} would like a short recorded follow-up on your
                submission: {pluralize(followUp.questionCount, "question")},
                about {followUp.totalSuggestedMinutes} minutes, answered in one
                take. Begin before{" "}
                {formatDateTime({
                  value: followUp.dueAt,
                  timeZone: displayTimeZone,
                })}
                .
              </p>
            </div>
            <AssessmentVisibilityDisclosure
              workspaceName={workspaceName}
              disclosure={disclosure}
              title="What the follow-up records"
            />
            {followUp.consentedAt === null ? (
              <FollowUpConsentForm assessmentId={assessmentId} />
            ) : (
              <OpenFollowUpLink
                assessmentId={assessmentId}
                label="Open follow-up"
              />
            )}
          </CardContent>
        </Card>
      );
    case AssessmentFollowUpStatus.InProgress:
      return (
        <Card>
          <CardContent className="flex flex-col gap-3">
            <h2 className="text-sm font-medium">Recorded follow-up</h2>
            <p className="text-muted-foreground text-sm text-pretty">
              Your follow-up is under way. Finish it before{" "}
              {formatDateTime({
                value: followUp.expiresAt,
                timeZone: displayTimeZone,
              })}
              .
            </p>
            <OpenFollowUpLink
              assessmentId={assessmentId}
              label="Resume follow-up"
            />
          </CardContent>
        </Card>
      );
    case AssessmentFollowUpStatus.Completed:
      return (
        <AlertBanner tone={StatusTone.Green} icon={CheckCircle}>
          Your follow-up is recorded. {workspaceName} will review it with your
          submission.
        </AlertBanner>
      );
    case AssessmentFollowUpStatus.Expired:
      return (
        <AlertBanner tone={StatusTone.Gray} icon={Clock}>
          The follow-up window has closed.
        </AlertBanner>
      );
  }
}
