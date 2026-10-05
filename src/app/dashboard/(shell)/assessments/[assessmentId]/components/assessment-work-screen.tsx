import Link from "next/link";
import { AssessmentProgressHeader } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/assessment-progress-header";
import { AiKeyToolCard } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/ai-key-card";
import { CandidateWorkbenchSection } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/candidate-workbench-section";
import { OwnHarnessToolCard } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/own-harness-tool-card";
import { RepositoryToolCard } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/repository-tool-card";
import { SubmitAssessmentFooter } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/submit-assessment-footer";
import {
  AssessmentEnvironment,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { buildWorkbenchRoute } from "@/lib/helpers/routes/build-workbench-route";
import type {
  AssessmentDashboard,
  CandidateSuccessCriterion,
  CodeAssessmentCandidateDetail,
} from "@/lib/types/assessments";
import type { HarnessActivity } from "@/lib/types/harness";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shadcn-components/tabs";
import { AssessmentMetricTiles } from "@/shared-components/assessment-metric-tiles";
import { AssessmentSizeDistribution } from "@/shared-components/assessment-size-distribution";
import { MarkdownContent } from "@/shared-components/markdown-content";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { SuccessCriteriaChecklist } from "@/shared-components/success-criteria-checklist";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** The working screen's left-pane tabs. */
enum AssessmentWorkTab {
  Brief = "brief",
  Evidence = "evidence",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentWorkScreenProps = {
  detail: CodeAssessmentCandidateDetail;
  /** Null before any work could have been read from the repository. */
  dashboard: AssessmentDashboard | null;
  /** Non-null only for an own-harness assessment the candidate can connect to. */
  harnessActivity: HarnessActivity | null;
  serverNow: Date;
};

type BriefPaneProps = {
  briefBody: string;
  successCriteria: CandidateSuccessCriterion[];
};

type EvidencePaneProps = {
  assessmentId: string;
  workspaceName: string;
  dashboard: AssessmentDashboard | null;
};

type ToolRailProps = {
  detail: CodeAssessmentCandidateDetail;
  harnessActivity: HarnessActivity | null;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// An empty brief still lists what will be checked.
function BriefPane({ briefBody, successCriteria }: BriefPaneProps) {
  return (
    <div className="flex flex-col gap-6">
      {briefBody.trim() === "" ? (
        <p className="text-muted-foreground text-sm text-pretty">
          No brief was written here. Your repository&apos;s README has the task.
        </p>
      ) : (
        <MarkdownContent content={briefBody} />
      )}
      <SuccessCriteriaChecklist criteria={successCriteria} />
    </div>
  );
}

function EvidencePane({
  assessmentId,
  workspaceName,
  dashboard,
}: EvidencePaneProps) {
  if (dashboard === null) {
    return (
      <p className="text-muted-foreground text-sm text-pretty">
        Nothing has been read from your repository yet.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold">
          What {workspaceName} can see right now
        </h2>
        <p className="text-muted-foreground text-sm text-pretty">
          Read from the pull requests, commits, and CI runs you push.
        </p>
      </div>
      <AssessmentMetricTiles metrics={dashboard.metrics} />
      <AssessmentSizeDistribution metrics={dashboard.metrics} />
      <CandidateWorkbenchSection
        assessmentId={assessmentId}
        dashboard={dashboard}
      />
    </div>
  );
}

// Each card shows only once its data exists, so a take-home without a paid key
// or an in-browser workbench attempt simply has fewer cards.
function ToolRail({ detail, harnessActivity }: ToolRailProps) {
  return (
    <aside className="flex flex-col gap-3 lg:sticky lg:top-25 lg:col-start-2 lg:row-start-1 lg:self-start">
      {detail.repository === null ? null : (
        <RepositoryToolCard repository={detail.repository} />
      )}
      {detail.environment === AssessmentEnvironment.Workbench ? (
        <PrimaryCtaButton asChild className="w-full cursor-pointer">
          {/* The recorder lives on this page, so a recorded attempt keeps it
              capturing by opening the workbench beside it. */}
          <Link
            href={buildWorkbenchRoute({ assessmentId: detail.id })}
            {...(detail.recordingConsent === null
              ? {}
              : { target: "_blank", rel: "noreferrer" })}
          >
            Open workbench
          </Link>
        </PrimaryCtaButton>
      ) : null}
      {harnessActivity === null ? null : (
        <OwnHarnessToolCard
          assessmentId={detail.id}
          activity={harnessActivity}
        />
      )}
      {detail.aiKey === null ? null : (
        <AiKeyToolCard
          aiKey={detail.aiKey}
          workspaceName={detail.workspaceName}
          displayTimeZone={detail.displayTimeZone}
        />
      )}
    </aside>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The brief leads because rereading it is what a candidate does most mid-attempt;
// the rail sits first in the DOM so it stacks above the brief on narrow screens.
/** The in-progress screen: the brief and evidence beside a rail of tools, with Submit pinned below. */
export function AssessmentWorkScreen({
  detail,
  dashboard,
  harnessActivity,
  serverNow,
}: AssessmentWorkScreenProps) {
  const commitCount = dashboard?.metrics.commitCount ?? null;

  return (
    <div className="flex flex-1 flex-col">
      <div className="grid flex-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-10">
        <ToolRail detail={detail} harnessActivity={harnessActivity} />

        <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-start-1">
          <AssessmentProgressHeader detail={detail} />
          <Tabs defaultValue={AssessmentWorkTab.Brief} className="gap-6">
            <TabsList variant="line">
              <TabsTrigger
                value={AssessmentWorkTab.Brief}
                className="flex-none cursor-pointer"
              >
                Brief
              </TabsTrigger>
              <TabsTrigger
                value={AssessmentWorkTab.Evidence}
                className="flex-none cursor-pointer"
              >
                Evidence
                {commitCount === null ? null : (
                  <span className="bg-muted text-foreground min-w-5 rounded-full px-1.5 text-center text-xs font-medium tabular-nums">
                    {commitCount}
                  </span>
                )}
              </TabsTrigger>
            </TabsList>
            <TabsContent value={AssessmentWorkTab.Brief}>
              <BriefPane
                briefBody={detail.briefBody}
                successCriteria={detail.successCriteria}
              />
            </TabsContent>
            <TabsContent value={AssessmentWorkTab.Evidence}>
              <EvidencePane
                assessmentId={detail.id}
                workspaceName={detail.workspaceName}
                dashboard={dashboard}
              />
            </TabsContent>
          </Tabs>
        </div>
      </div>

      <SubmitAssessmentFooter
        assessmentId={detail.id}
        workspaceName={detail.workspaceName}
        defaultBranch={detail.repository?.defaultBranch ?? null}
        commitCount={commitCount}
        timedDueAt={
          detail.format === AssessmentFormat.Timed ? detail.dueAt : null
        }
        serverNow={serverNow}
      />
    </div>
  );
}
