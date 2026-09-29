import { ArrowRight, Plus, Sparkle } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { CreateRoleForm } from "@/app/org/[orgSlug]/roles/components/create-role-form";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { TourTarget } from "@/lib/enums/onboarding";
import {
  OrgSection,
  OrgSettingsTab,
  OverviewSetupStepKey,
  OverviewSetupStepState,
} from "@/lib/enums/organizations";
import { cn } from "@/lib/helpers/common/cn";
import {
  buildCopilotRoute,
  buildOrgNewRoleAssessmentRoute,
  buildOrgRoleAssessmentRoute,
  buildOrgRoleRoute,
  buildOrgRoute,
  buildOrgTabRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { OverviewSetupStep } from "@/lib/types/organizations";
import type { RoleAssessmentSummary, RoleSummary } from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";
import { TourAnchor } from "@/shared-components/tour-anchor";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GetStartedBoxProps = {
  organizationId: string;
  organizationName: string;
  orgSlug: string;
  steps: OverviewSetupStep[];
  /** Every role in the workspace, newest first. */
  roles: RoleSummary[];
  /** Every non-archived assessment the workspace's roles host, drafts included. */
  roleAssessments: RoleAssessmentSummary[];
};

type SetupStepCopy = {
  title: string;
  description: string;
  /** Shown in place of an action while an earlier step is outstanding; null for a step that never waits. */
  lockedHint: string | null;
};

/** What a step's action links to, resolved once for every row. */
type SetupStepTargets = {
  organizationId: string;
  orgSlug: string;
  newestRole: RoleSummary | undefined;
  draftRoleAssessment: RoleAssessmentSummary | undefined;
};

type SetupStepPartProps = {
  step: OverviewSetupStep;
  targets: SetupStepTargets;
};

type StepMarkerProps = {
  step: OverviewSetupStep;
};

type SetupHeadingProps = {
  headline: string;
  completedCount: number;
  totalCount: number;
};

type CopilotLineProps = {
  orgSlug: string;
};

type BuildSetupHeadlineInput = {
  organizationName: string;
  /** The step the viewer can take now, or undefined when every open step waits on someone else. */
  nextStep: OverviewSetupStep | undefined;
  targets: SetupStepTargets;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SETUP_STEP_COPY: Record<OverviewSetupStepKey, SetupStepCopy> = {
  [OverviewSetupStepKey.CreateRole]: {
    title: "Create a role",
    description:
      "The position you are hiring for. Candidates and their assessments are organised under it.",
    lockedHint: null,
  },
  [OverviewSetupStepKey.AddAssessment]: {
    title: "Add an assessment to your role",
    description:
      "A take-home candidates build in their own repo. Write the brief, then publish it.",
    lockedHint: "Create a role first",
  },
  [OverviewSetupStepKey.ConnectGithub]: {
    title: "Connect GitHub",
    description:
      "Each candidate's repo is created in your GitHub organisation, so you can watch the work as it happens.",
    lockedHint: null,
  },
  [OverviewSetupStepKey.SendAssessment]: {
    title: "Send it to a candidate",
    description:
      "Find someone in search and send them the assessment. Their progress shows up here.",
    lockedHint: "Needs a published assessment and GitHub",
  },
  [OverviewSetupStepKey.AddCompanyContext]: {
    title: "Add company context",
    description:
      "Handbooks, engineering docs and roadmaps ground the copilot and your briefs.",
    lockedHint: null,
  },
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The checklist's headline, phrased around the step the viewer can take next. */
function buildSetupHeadline({
  organizationName,
  nextStep,
  targets,
}: BuildSetupHeadlineInput): string {
  const roleName = targets.newestRole?.name ?? "your role";

  switch (nextStep?.key) {
    case OverviewSetupStepKey.AddAssessment:
      return targets.draftRoleAssessment === undefined
        ? `Let's define an assessment for ${roleName}`
        : `Let's finish the assessment for ${roleName}`;
    case OverviewSetupStepKey.ConnectGithub:
      return `Let's connect ${organizationName} to GitHub`;
    case OverviewSetupStepKey.SendAssessment:
      return `Let's find a candidate for ${roleName}`;
    case OverviewSetupStepKey.AddCompanyContext:
      return `Let's teach recruit-me about ${organizationName}`;
    case OverviewSetupStepKey.CreateRole:
    case undefined:
      return `Let's get ${organizationName} hiring`;
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Keyed by its text so a finished step remounts the headline, which replays the fade-in.
function SetupHeading({
  headline,
  completedCount,
  totalCount,
}: SetupHeadingProps) {
  return (
    <div className="flex flex-col gap-[clamp(1rem,4svh,2rem)]">
      <div className="flex flex-col gap-3">
        <h1
          key={headline}
          className="animate-in fade-in-0 slide-in-from-bottom-1 from-foreground to-primary bg-linear-to-r bg-clip-text pb-1 text-2xl font-semibold tracking-tight [@media(min-height:900px)]:text-3xl text-balance text-transparent duration-500 motion-reduce:animate-none"
        >
          {headline}
        </h1>
        <p className="text-muted-foreground text-base text-pretty">
          Hire from real work, not résumés. Set up one role and send its first
          assessment; this page fills in as candidates start.
        </p>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-muted-foreground shrink-0 text-sm tabular-nums">
          {completedCount} of {totalCount} done
        </span>
        <div
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={0}
          aria-valuemax={totalCount}
          aria-valuenow={completedCount}
          className="bg-muted h-1.5 flex-1 overflow-hidden rounded-full"
        >
          <div
            className="from-chart-3 to-primary h-full rounded-full bg-linear-to-r transition-[width] duration-700"
            style={{ width: `${(completedCount / totalCount) * 100}%` }}
          />
        </div>
      </div>
    </div>
  );
}

function StepMarker({ step }: StepMarkerProps) {
  if (step.state === OverviewSetupStepState.Next) {
    return (
      <span
        aria-hidden
        className="border-primary bg-primary/10 mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border-2"
      >
        <span className="bg-primary size-2.5 rounded-full" />
      </span>
    );
  }

  return (
    <span
      aria-hidden
      className="border-border size-6 shrink-0 rounded-full border-2 border-dashed"
    />
  );
}

function StepAction({ step, targets }: SetupStepPartProps) {
  const { organizationId, orgSlug, newestRole, draftRoleAssessment } = targets;
  const isNext = step.state === OverviewSetupStepState.Next;
  const variant = isNext ? "default" : "outline";
  const size = isNext ? "default" : "sm";

  switch (step.key) {
    case OverviewSetupStepKey.CreateRole:
      return (
        <TourAnchor target={TourTarget.SetupCreateRole}>
          <CreateRoleForm organizationId={organizationId} orgSlug={orgSlug} />
        </TourAnchor>
      );
    case OverviewSetupStepKey.AddAssessment:
      if (draftRoleAssessment !== undefined) {
        return (
          <Button asChild variant={variant} size={size} className="cursor-pointer">
            <Link
              href={buildOrgRoleAssessmentRoute({
                slug: orgSlug,
                roleId: draftRoleAssessment.roleId,
                roleAssessmentId: draftRoleAssessment.id,
              })}
            >
              Finish your draft
            </Link>
          </Button>
        );
      }
      if (newestRole === undefined) return null;
      return (
        <Button asChild variant={variant} size={size} className="cursor-pointer">
          <Link href={buildOrgNewRoleAssessmentRoute({ slug: orgSlug, roleId: newestRole.id })}>
            <Plus aria-hidden />
            Add an assessment
          </Link>
        </Button>
      );
    case OverviewSetupStepKey.ConnectGithub:
      return (
        <Button asChild variant={variant} size={size} className="cursor-pointer">
          <Link
            href={buildOrgTabRoute({
              slug: orgSlug,
              section: OrgSection.Settings,
              tab: OrgSettingsTab.Github,
            })}
          >
            Connect GitHub
          </Link>
        </Button>
      );
    case OverviewSetupStepKey.SendAssessment:
      return (
        <Button asChild variant={variant} size={size} className="cursor-pointer">
          <Link href={buildOrgRoute({ slug: orgSlug, section: OrgSection.Search })}>
            Find candidates
          </Link>
        </Button>
      );
    case OverviewSetupStepKey.AddCompanyContext:
      return (
        <Button asChild variant={variant} size={size} className="cursor-pointer">
          <Link
            href={buildOrgTabRoute({
              slug: orgSlug,
              section: OrgSection.Settings,
              tab: OrgSettingsTab.CompanyContext,
            })}
          >
            Add documents
          </Link>
        </Button>
      );
  }
}

// Once a role exists the assessment step names it, linked, so the step reads
// as the concrete thing to do rather than "your role".
function StepTitle({ step, targets }: SetupStepPartProps) {
  const { orgSlug, newestRole } = targets;

  if (step.key === OverviewSetupStepKey.AddAssessment && newestRole !== undefined) {
    return (
      <>
        Add an assessment to{" "}
        <Link
          href={buildOrgRoleRoute({ slug: orgSlug, roleId: newestRole.id })}
          className="focus-visible:ring-ring/50 cursor-pointer rounded-sm underline decoration-muted-foreground/40 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-[3px]"
        >
          {newestRole.name}
        </Link>
      </>
    );
  }
  return SETUP_STEP_COPY[step.key].title;
}

function StepTrail({ step, targets }: SetupStepPartProps) {
  if (step.state === OverviewSetupStepState.Locked) {
    return (
      <span className="text-muted-foreground text-sm">
        {SETUP_STEP_COPY[step.key].lockedHint}
      </span>
    );
  }
  if (step.state === OverviewSetupStepState.NeedsManager) {
    return (
      <span className="text-muted-foreground text-sm">Ask an owner or admin</span>
    );
  }
  return <StepAction step={step} targets={targets} />;
}

function CurrentStepCard({ step, targets }: SetupStepPartProps) {
  const copy = SETUP_STEP_COPY[step.key];

  return (
    <li className="from-accent/30 to-card border-border flex gap-4 rounded-2xl border bg-linear-to-b p-5 [@media(min-height:900px)]:p-6">
      <StepMarker step={step} />
      <div className="flex min-w-0 flex-1 flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <span className="text-lg leading-snug font-semibold">
            <StepTitle step={step} targets={targets} />
          </span>
          <span className="text-muted-foreground text-base text-pretty">
            {copy.description}
          </span>
        </div>
        <div className="flex">
          <StepAction step={step} targets={targets} />
        </div>
      </div>
    </li>
  );
}

function PendingStepLine({ step, targets }: SetupStepPartProps) {
  return (
    <li
      className={cn(
        "flex min-h-12 items-center gap-4 px-5 py-2 text-base [@media(min-height:900px)]:px-6",
        step.state === OverviewSetupStepState.Locked && "opacity-60",
      )}
    >
      <StepMarker step={step} />
      <span className="min-w-0 flex-1 truncate font-medium">
        <StepTitle step={step} targets={targets} />
      </span>
      <div className="flex shrink-0 items-center">
        <StepTrail step={step} targets={targets} />
      </div>
    </li>
  );
}

function SetupStepItem({ step, targets }: SetupStepPartProps) {
  switch (step.state) {
    case OverviewSetupStepState.Done:
      return null;
    case OverviewSetupStepState.Next:
      return <CurrentStepCard step={step} targets={targets} />;
    case OverviewSetupStepState.Open:
    case OverviewSetupStepState.Locked:
    case OverviewSetupStepState.NeedsManager:
      return <PendingStepLine step={step} targets={targets} />;
  }
}

function CopilotLine({ orgSlug }: CopilotLineProps) {
  return (
    <p className="text-muted-foreground flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-base">
      <Sparkle weight="fill" aria-hidden className="text-primary size-4" />
      Rather talk it through?
      <Link
        href={buildCopilotRoute({ slug: orgSlug })}
        className="text-foreground focus-visible:ring-ring/50 inline-flex cursor-pointer items-center gap-1 rounded-sm font-medium outline-none hover:underline focus-visible:ring-[3px]"
      >
        Copilot can draft it for you
        <ArrowRight aria-hidden className="size-4" />
      </Link>
    </p>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Finished steps are counted by the progress bar rather than listed; the next
// step gets the only card and the rest wait below it as single lines.
/** The overview's getting-started checklist for a workspace that has not sent an assessment yet. */
export function GetStartedBox({
  organizationId,
  organizationName,
  orgSlug,
  steps,
  roles,
  roleAssessments,
}: GetStartedBoxProps) {
  const completedCount = steps.filter(
    (step) => step.state === OverviewSetupStepState.Done,
  ).length;
  const targets: SetupStepTargets = {
    organizationId,
    orgSlug,
    newestRole: roles[0],
    draftRoleAssessment: roleAssessments.find(
      (roleAssessment) => roleAssessment.status === RoleAssessmentStatus.Draft,
    ),
  };

  return (
    <section
      aria-label="Get started"
      className="mx-auto flex w-full max-w-2xl flex-col gap-[clamp(1.5rem,6svh,4rem)] py-[clamp(0.75rem,6svh,4rem)]"
    >
      <SetupHeading
        headline={buildSetupHeadline({
          organizationName,
          nextStep: steps.find(
            (step) => step.state === OverviewSetupStepState.Next,
          ),
          targets,
        })}
        completedCount={completedCount}
        totalCount={steps.length}
      />
      <ol className="flex flex-col gap-[clamp(0.25rem,1.5svh,0.75rem)]">
        {steps.map((step) => (
          <SetupStepItem key={step.key} step={step} targets={targets} />
        ))}
      </ol>
      <CopilotLine orgSlug={orgSlug} />
    </section>
  );
}
