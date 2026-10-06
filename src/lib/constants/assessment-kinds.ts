import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { AssessmentRecordingStream } from "@/lib/enums/assessment-recordings";
import {
  AssessmentDetailSection,
  AssessmentKind,
  AssessmentSetupStep,
} from "@/lib/enums/assessments";
import type { AssessmentKindPolicy } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// On outside production while the call runtime is built; production waits on
// the consent review.
/** Whether a job simulation can be created, issued or taken. */
export const SIMULATION_KIND_ENABLED = process.env.NODE_ENV !== "production";

// Data only: lifecycle services switch on the kind exhaustively instead, so a
// new kind fails the typecheck everywhere behaviour differs.
/** What each assessment kind allows, in one place. */
export const ASSESSMENT_KIND_POLICIES: Record<
  AssessmentKind,
  AssessmentKindPolicy
> = {
  [AssessmentKind.Code]: {
    label: "Coding task",
    description:
      "The candidate builds something in a repository, with their own tools and AI.",
    evals: [
      AssessmentEval.Code,
      AssessmentEval.AiCollaboration,
      AssessmentEval.EngineeringProcess,
    ],
    workSessionStreams: [AssessmentRecordingStream.Screen],
    setupSteps: [
      AssessmentSetupStep.Type,
      AssessmentSetupStep.TaskType,
      AssessmentSetupStep.Name,
      AssessmentSetupStep.Format,
      AssessmentSetupStep.Timing,
      AssessmentSetupStep.Brief,
      AssessmentSetupStep.Reference,
      AssessmentSetupStep.Criteria,
      AssessmentSetupStep.Environment,
      AssessmentSetupStep.Evals,
      AssessmentSetupStep.AiKeys,
      AssessmentSetupStep.FollowUp,
      AssessmentSetupStep.Review,
    ],
    detailSections: [
      AssessmentDetailSection.Outcomes,
      AssessmentDetailSection.Delivered,
      AssessmentDetailSection.WorkingWithAi,
      AssessmentDetailSection.Recording,
      AssessmentDetailSection.FollowUp,
    ],
  },
  [AssessmentKind.Simulation]: {
    label: "Job simulation",
    description:
      "The candidate reads a case, then takes a live call from an AI customer.",
    // The screen and camera are for the hiring team to watch, never sent to a model.
    evals: [],
    // The camera shows who is speaking on the call.
    workSessionStreams: [
      AssessmentRecordingStream.Screen,
      AssessmentRecordingStream.Camera,
    ],
    // No Evals step until a simulation has an eval to switch on. Timing comes
    // before the scenario, whose call length must fit inside the time limit.
    setupSteps: [
      AssessmentSetupStep.Type,
      AssessmentSetupStep.Name,
      AssessmentSetupStep.Timing,
      AssessmentSetupStep.Scenario,
      AssessmentSetupStep.Review,
    ],
    detailSections: [],
  },
};
