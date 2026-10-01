import type { AssessmentEnvironment } from "@/lib/enums/assessments";
import type {
  TimedAssessmentDemoParam,
  TimedAssessmentDemoStage,
  TimedAssessmentDemoTimeLeft,
} from "@/lib/enums/timed-assessment-demo";
import type {
  AssessmentDashboard,
  CodeAssessmentCandidateDetail,
} from "@/lib/types/assessments";
import type { HarnessActivity } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** Which screen the dev timed-assessment demo shows, and the attempt's settings. */
export type TimedAssessmentDemoScenario = {
  stage: TimedAssessmentDemoStage;
  /** Read only while the attempt is in progress. */
  timeLeft: TimedAssessmentDemoTimeLeft;
  environment: AssessmentEnvironment;
  isRecorded: boolean;
  hasFollowUp: boolean;
  hasAiKey: boolean;
};

/** The dev demo route's raw search params. */
export type TimedAssessmentDemoSearchParams = Partial<
  Record<TimedAssessmentDemoParam, string | string[]>
>;

/** A demo scenario and the instant it is rendered at, which every fixture date hangs off. */
export type BuildTimedAssessmentDemoFixtureInput = {
  scenario: TimedAssessmentDemoScenario;
  now: Date;
};

/** Everything the candidate assessment screen reads, hardcoded for one demo scenario. */
export type TimedAssessmentDemoFixture = {
  detail: CodeAssessmentCandidateDetail;
  dashboard: AssessmentDashboard | null;
  harnessActivity: HarnessActivity | null;
};

/** One labelled option of a demo control, with the scenario choosing it produces. */
export type TimedAssessmentDemoOption = {
  label: string;
  scenario: TimedAssessmentDemoScenario;
  isSelected: boolean;
};
