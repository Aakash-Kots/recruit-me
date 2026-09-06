import { notFound } from "next/navigation";
import { BookingInvitePanel } from "@/app/org/[orgSlug]/leads/[leadId]/components/booking-invite-panel";
import { AssessmentCard } from "@/app/org/[orgSlug]/leads/[leadId]/components/assessment-card";
import { CallForm } from "@/app/org/[orgSlug]/leads/[leadId]/components/call-form";
import { IssueAssessmentForm } from "@/app/org/[orgSlug]/leads/[leadId]/components/issue-assessment-form";
import { LeadHeader } from "@/app/org/[orgSlug]/leads/[leadId]/components/lead-header";
import { LeadNotes } from "@/app/org/[orgSlug]/leads/[leadId]/components/lead-notes";
import { LeadProfilePanel } from "@/app/org/[orgSlug]/leads/[leadId]/components/lead-profile-panel";
import { LeadTimeline } from "@/app/org/[orgSlug]/leads/[leadId]/components/lead-timeline";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { CallFormMode, CallLinkKind } from "@/lib/enums/calls";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { LeadNotFoundError } from "@/lib/errors/leads";
import type { LeadCallControls } from "@/lib/types/leads";
import { Card, CardContent } from "@/shadcn-components/card";
import { requireWorkspace } from "@/server/organizations";
import { listBriefs } from "@/server/services/assessment-briefs/list-briefs";
import { listLeadAssessments } from "@/server/services/assessments/list-lead-assessments";
import { loadLeadDetail } from "@/server/services/leads/load-lead-detail";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LeadDetailPanelProps = {
  orgSlug: string;
  leadId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access, reads the lead in one go, and lays out its two columns. */
export async function LeadDetailPanel({
  orgSlug,
  leadId,
}: LeadDetailPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  // A lead belonging to another workspace and one that never existed are the
  // same answer, so an id cannot be used to probe for people.
  const detail = await loadLeadDetail({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    leadId,
    now: new Date(),
  }).catch((error: unknown) => {
    if (error instanceof LeadNotFoundError) notFound();
    throw error;
  });

  // Only a link that has proven it round-trips its token can be sent: an
  // unverified one loses every booking through it and says nothing about it.
  const verifiedCallLinks = detail.callLinks.filter(
    (callLink) =>
      callLink.kind === CallLinkKind.CalCom &&
      callLink.bookingFieldVerifiedAt !== null,
  );

  const callControls: LeadCallControls = {
    organizationId: workspace.organizationId,
    stages: detail.stages,
    callLinks: detail.callLinks,
    members: detail.members,
  };

  const isManager = ORGANIZATION_MANAGER_ROLES.includes(workspace.role);
  const [assessments, briefs] = await Promise.all([
    listLeadAssessments({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      leadId,
    }),
    isManager
      ? listBriefs({
          organizationId: workspace.organizationId,
          actorUserId: workspace.userId,
        })
      : Promise.resolve([]),
  ]);
  const activeBriefs = briefs.filter(
    (brief) => brief.status === AssessmentBriefStatus.Active,
  );

  return (
    <div className="flex w-full flex-col gap-6">
      <LeadHeader
        organizationId={workspace.organizationId}
        orgSlug={orgSlug}
        lead={detail.lead}
        candidate={detail.candidate}
        stages={detail.stages}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <LeadProfilePanel
          candidate={detail.candidate}
          verdicts={detail.verdicts}
          repositories={detail.repositories}
          citedEvidence={detail.citedEvidence}
        />

        <div className="flex flex-col gap-6">
          <Card>
            <CardContent className="flex flex-col gap-3">
              <h2 className="text-sm font-medium">Schedule a call</h2>
              <CallForm
                mode={CallFormMode.Create}
                organizationId={workspace.organizationId}
                leadId={leadId}
                callLinks={detail.callLinks}
                members={detail.members}
              />
            </CardContent>
          </Card>

          {detail.schedulingStatus === null ? null : (
            <Card>
              <CardContent className="flex flex-col gap-3">
                <h2 className="text-sm font-medium">Send a booking link</h2>
                <BookingInvitePanel
                  organizationId={workspace.organizationId}
                  leadId={leadId}
                  verifiedCallLinks={verifiedCallLinks}
                  invites={detail.bookingInvites}
                />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="flex flex-col gap-3">
              <h2 className="text-sm font-medium">Assessments</h2>
              {isManager ? (
                <IssueAssessmentForm
                  organizationId={workspace.organizationId}
                  leadId={leadId}
                  briefs={activeBriefs}
                />
              ) : null}
              {assessments.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  No assessments issued to this lead yet.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {assessments.map((assessment) => (
                    <AssessmentCard
                      key={assessment.id}
                      orgSlug={orgSlug}
                      assessment={assessment}
                    />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex flex-col gap-3">
              <h2 className="text-sm font-medium">Timeline</h2>
              <LeadTimeline
                entries={detail.timeline}
                controls={callControls}
              />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex flex-col gap-3">
              <h2 className="text-sm font-medium">Notes</h2>
              <LeadNotes
                organizationId={workspace.organizationId}
                leadId={leadId}
                notes={detail.notes}
                viewerUserId={workspace.userId}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
