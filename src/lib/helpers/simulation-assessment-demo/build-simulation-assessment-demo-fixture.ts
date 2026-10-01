import {
  addDays,
  addHours,
  addMinutes,
  addSeconds,
  subHours,
  subMinutes,
} from "date-fns";
import {
  SIMULATION_ASSESSMENT_DEMO_AUTO_ANSWER_LEAD_SECONDS,
  SIMULATION_ASSESSMENT_DEMO_ID,
  SIMULATION_ASSESSMENT_DEMO_START_WINDOW_HOURS,
  SIMULATION_ASSESSMENT_DEMO_TEMPLATE_KEY,
  SIMULATION_ASSESSMENT_DEMO_TIME_LIMIT_MINUTES,
  SIMULATION_ASSESSMENT_DEMO_TIME_ZONE,
  SIMULATION_ASSESSMENT_DEMO_WORKSPACE_NAME,
} from "@/lib/constants/simulation-assessment-demo";
import { SIMULATION_SCENARIO_TEMPLATES } from "@/lib/constants/simulation-templates";
import { SIMULATION_AUTO_ANSWER_BUFFER_SECONDS } from "@/lib/constants/simulations";
import {
  AssessmentCollectionReason,
  AssessmentFormat,
  AssessmentKind,
  AssessmentStartEligibility,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  SimulationAssessmentDemoCall,
  SimulationAssessmentDemoStage,
} from "@/lib/enums/simulation-assessment-demo";
import { resolveSimulationCallRecordingConsent } from "@/lib/helpers/simulations/resolve-simulation-call-recording-consent";
import { resolveSimulationDisclosure } from "@/lib/helpers/simulations/resolve-simulation-disclosure";
import { toCandidateSimulationExercise } from "@/lib/helpers/simulations/to-candidate-simulation-exercise";
import type { SimulationAssessmentCandidateDetail } from "@/lib/types/assessments";
import type { BuildSimulationAssessmentDemoFixtureInput } from "@/lib/types/simulation-assessment-demo";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DemoClock = {
  startBy: Date | null;
  startedAt: Date | null;
  dueAt: Date | null;
  submittedAt: Date | null;
};

type BuildDemoClockInput = BuildSimulationAssessmentDemoFixtureInput & {
  maxCallMinutes: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STAGE_STATUSES: Record<SimulationAssessmentDemoStage, AssessmentStatus> =
  {
    [SimulationAssessmentDemoStage.Invited]: AssessmentStatus.Invited,
    [SimulationAssessmentDemoStage.Ready]: AssessmentStatus.Ready,
    [SimulationAssessmentDemoStage.StartWindowClosed]: AssessmentStatus.Ready,
    [SimulationAssessmentDemoStage.InProgress]: AssessmentStatus.InProgress,
    [SimulationAssessmentDemoStage.Submitted]: AssessmentStatus.Submitted,
    [SimulationAssessmentDemoStage.TimeExpired]: AssessmentStatus.Submitted,
    [SimulationAssessmentDemoStage.Declined]: AssessmentStatus.Declined,
  };

const STAGE_COLLECTION_REASONS: Partial<
  Record<SimulationAssessmentDemoStage, AssessmentCollectionReason>
> = {
  [SimulationAssessmentDemoStage.Submitted]:
    AssessmentCollectionReason.Submitted,
  [SimulationAssessmentDemoStage.TimeExpired]:
    AssessmentCollectionReason.TimeExpired,
};

// Four minutes in, so the ringing call is still well clear of its auto-answer.
const IN_PROGRESS_MINUTES_LEFT = 16;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Every instant hangs off `now`, so a reload always lands on the same moment of
// the stage; the auto-answer variant puts the clock just inside the warning.
function buildDemoClock({
  scenario,
  now,
  maxCallMinutes,
}: BuildDemoClockInput): DemoClock {
  const acceptedStartBy = addHours(
    subHours(now, 1),
    SIMULATION_ASSESSMENT_DEMO_START_WINDOW_HOURS,
  );
  switch (scenario.stage) {
    case SimulationAssessmentDemoStage.Invited:
    case SimulationAssessmentDemoStage.Declined:
      return { startBy: null, startedAt: null, dueAt: null, submittedAt: null };
    case SimulationAssessmentDemoStage.Ready:
      return {
        startBy: acceptedStartBy,
        startedAt: null,
        dueAt: null,
        submittedAt: null,
      };
    case SimulationAssessmentDemoStage.StartWindowClosed:
      return {
        startBy: subHours(now, 2),
        startedAt: null,
        dueAt: null,
        submittedAt: null,
      };
    case SimulationAssessmentDemoStage.InProgress: {
      const dueAt =
        scenario.call === SimulationAssessmentDemoCall.AutoAnswerWarning
          ? addSeconds(
              now,
              maxCallMinutes * 60 +
                SIMULATION_AUTO_ANSWER_BUFFER_SECONDS +
                SIMULATION_ASSESSMENT_DEMO_AUTO_ANSWER_LEAD_SECONDS,
            )
          : addMinutes(now, IN_PROGRESS_MINUTES_LEFT);
      return {
        startBy: acceptedStartBy,
        startedAt: subMinutes(
          dueAt,
          SIMULATION_ASSESSMENT_DEMO_TIME_LIMIT_MINUTES,
        ),
        dueAt,
        submittedAt: null,
      };
    }
    case SimulationAssessmentDemoStage.Submitted: {
      const dueAt = addMinutes(now, 9);
      return {
        startBy: acceptedStartBy,
        startedAt: subMinutes(
          dueAt,
          SIMULATION_ASSESSMENT_DEMO_TIME_LIMIT_MINUTES,
        ),
        dueAt,
        submittedAt: subMinutes(now, 1),
      };
    }
    case SimulationAssessmentDemoStage.TimeExpired: {
      const dueAt = subMinutes(now, 1);
      return {
        startBy: acceptedStartBy,
        startedAt: subMinutes(
          dueAt,
          SIMULATION_ASSESSMENT_DEMO_TIME_LIMIT_MINUTES,
        ),
        dueAt,
        submittedAt: dueAt,
      };
    }
    default: {
      const unhandled: never = scenario.stage;
      throw new Error(`Unhandled demo stage: ${String(unhandled)}`);
    }
  }
}

function resolveDemoStartEligibility(
  stage: SimulationAssessmentDemoStage,
): AssessmentStartEligibility {
  switch (stage) {
    case SimulationAssessmentDemoStage.Ready:
      return AssessmentStartEligibility.Eligible;
    case SimulationAssessmentDemoStage.StartWindowClosed:
      return AssessmentStartEligibility.StartWindowClosed;
    default:
      return AssessmentStartEligibility.NotReady;
  }
}

// The exercise goes through the real candidate projection, so the demo can
// never show a field the candidate's browser would not receive.
/** The simulation candidate detail, hardcoded for one dev demo scenario. */
export function buildSimulationAssessmentDemoFixture(
  input: BuildSimulationAssessmentDemoFixtureInput,
): SimulationAssessmentCandidateDetail {
  const { scenario, now } = input;
  const template = SIMULATION_SCENARIO_TEMPLATES.find(
    (candidate) => candidate.key === SIMULATION_ASSESSMENT_DEMO_TEMPLATE_KEY,
  );
  if (!template) {
    throw new Error(
      `No simulation template ${SIMULATION_ASSESSMENT_DEMO_TEMPLATE_KEY}`,
    );
  }
  const simulation = toCandidateSimulationExercise(template.exercise);
  const clock = buildDemoClock({
    ...input,
    maxCallMinutes: simulation.maxCallMinutes,
  });

  return {
    id: SIMULATION_ASSESSMENT_DEMO_ID,
    kind: AssessmentKind.Simulation,
    environment: null,
    status: STAGE_STATUSES[scenario.stage],
    workspaceName: SIMULATION_ASSESSMENT_DEMO_WORKSPACE_NAME,
    briefTitle: simulation.title,
    briefBody: "",
    expectedHours: SIMULATION_ASSESSMENT_DEMO_TIME_LIMIT_MINUTES / 60,
    deadlineDays: SIMULATION_ASSESSMENT_DEMO_START_WINDOW_HOURS / 24,
    dueAt: clock.dueAt,
    isOverdue: false,
    invitationExpiresAt: addDays(now, 6),
    displayTimeZone: SIMULATION_ASSESSMENT_DEMO_TIME_ZONE,
    format: AssessmentFormat.Timed,
    timeLimitMinutes: SIMULATION_ASSESSMENT_DEMO_TIME_LIMIT_MINUTES,
    startWindowHours: SIMULATION_ASSESSMENT_DEMO_START_WINDOW_HOURS,
    startBy: clock.startBy,
    startedAt: clock.startedAt,
    isScreenRecorded: true,
    submittedAt: clock.submittedAt,
    collectionReason: STAGE_COLLECTION_REASONS[scenario.stage] ?? null,
    startEligibility: resolveDemoStartEligibility(scenario.stage),
    disclosure: resolveSimulationDisclosure(null),
    recordingConsent: resolveSimulationCallRecordingConsent(null),
    simulation,
    // Unlinked on purpose: a simulation never asks for GitHub.
    hasLinkedGithub: false,
    hasProvisioningFailed: false,
    submissionHeadSha: null,
    repository: null,
    pinnedFollowUp: null,
    followUpDisclosure: null,
    followUp: null,
    aiKeyProviders: [],
    aiKey: null,
  };
}
