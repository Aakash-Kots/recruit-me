import { ClipboardText } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { CreateBriefForm } from "@/app/org/[orgSlug]/briefs/components/create-brief-form";
import { ASSESSMENT_BRIEF_STATUS_LABELS } from "@/lib/constants/assessments";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { buildOrgBriefRoute } from "@/lib/helpers/routes/build-org-route";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import { Badge } from "@/shadcn-components/badge";
import { Card, CardContent } from "@/shadcn-components/card";
import { requireWorkspace } from "@/server/organizations";
import { listBriefs } from "@/server/services/assessment-briefs/list-briefs";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefsPanelProps = {
  orgSlug: string;
};

type BriefCardProps = {
  orgSlug: string;
  brief: AssessmentBriefSummary;
};

type BriefGroupProps = {
  orgSlug: string;
  title: string;
  briefs: AssessmentBriefSummary[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function BriefCard({ orgSlug, brief }: BriefCardProps) {
  return (
    <Link
      href={buildOrgBriefRoute({ slug: orgSlug, briefId: brief.id })}
      className="cursor-pointer"
    >
      <Card className="hover:border-primary/40 transition-colors">
        <CardContent className="flex flex-col gap-1.5">
          <div className="flex items-start justify-between gap-3">
            <span className="font-medium">{brief.title}</span>
            <Badge variant="secondary">
              {ASSESSMENT_BRIEF_STATUS_LABELS[brief.status]}
            </Badge>
          </div>
          {brief.stackTags.length === 0 ? null : (
            <div className="flex flex-wrap gap-1.5">
              {brief.stackTags.map((tag) => (
                <Badge key={tag} variant="outline">
                  {tag}
                </Badge>
              ))}
            </div>
          )}
          <span className="text-muted-foreground font-mono text-xs">
            ~{brief.expectedHours}h · {brief.deadlineDays}d ·{" "}
            {brief.criterionCount === 1
              ? "1 rubric criterion"
              : `${brief.criterionCount} rubric criteria`}
          </span>
        </CardContent>
      </Card>
    </Link>
  );
}

function BriefGroup({ orgSlug, title, briefs }: BriefGroupProps) {
  if (briefs.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-muted-foreground text-sm font-medium">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {briefs.map((brief) => (
          <BriefCard key={brief.id} orgSlug={orgSlug} brief={brief} />
        ))}
      </div>
    </section>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's briefs, the issuable ones first, with the way to add another. */
export async function BriefsPanel({ orgSlug }: BriefsPanelProps) {
  const workspace = await requireWorkspace(orgSlug);
  const briefs = await listBriefs({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
  });

  const active = briefs.filter(
    (brief) => brief.status === AssessmentBriefStatus.Active,
  );
  const draft = briefs.filter(
    (brief) => brief.status === AssessmentBriefStatus.Draft,
  );
  const archived = briefs.filter(
    (brief) => brief.status === AssessmentBriefStatus.Archived,
  );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Briefs</h1>
        {ORGANIZATION_MANAGER_ROLES.includes(workspace.role) ? (
          <CreateBriefForm
            organizationId={workspace.organizationId}
            orgSlug={orgSlug}
          />
        ) : null}
      </div>

      {briefs.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <ClipboardText aria-hidden className="text-muted-foreground size-6" />
            <p className="text-sm font-medium">No briefs yet</p>
            <p className="text-muted-foreground max-w-sm text-sm text-pretty">
              A brief is the project you ask candidates to build, and the rubric
              you will score it against. Write one, then send it to a lead.
            </p>
          </CardContent>
        </Card>
      ) : null}

      <BriefGroup orgSlug={orgSlug} title="Active" briefs={active} />
      <BriefGroup orgSlug={orgSlug} title="Draft" briefs={draft} />
      <BriefGroup orgSlug={orgSlug} title="Archived" briefs={archived} />
    </div>
  );
}
