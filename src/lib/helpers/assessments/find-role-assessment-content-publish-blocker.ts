import { CODE_TASK_TYPE_POLICIES } from "@/lib/constants/code-task-types";
import { SIMULATION_SCENARIO_GAP_MESSAGES } from "@/lib/constants/simulations";
import { AssessmentKind, CodeTaskType } from "@/lib/enums/assessments";
import { resolveCodeTaskType } from "@/lib/helpers/assessments/resolve-code-task-type";
import { listSimulationExerciseGaps } from "@/lib/helpers/simulations/list-simulation-exercise-gaps";
import type { CodeTaskReference } from "@/lib/schemas";
import type { FindRoleAssessmentContentPublishBlockerInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Commands stay optional until a check runner executes them; the facts a
// grader reads to judge the work are what a type can't go out without.
/** Whether a grader reference carries every fact its task type needs. */
function isCodeTaskReferenceComplete(reference: CodeTaskReference): boolean {
  switch (reference.type) {
    case CodeTaskType.BugFix:
      return (
        reference.bugs.length > 0 &&
        reference.bugs.every(
          (bug) =>
            bug.symptom !== "" && bug.rootCause !== "" && bug.location !== "",
        )
      );
    case CodeTaskType.Refactor:
      return reference.preserve !== "" && reference.smell !== "";
    case CodeTaskType.Performance:
      return (
        reference.metric !== "" &&
        reference.baseline !== "" &&
        reference.target !== ""
      );
    case CodeTaskType.ExtendCodebase:
    case CodeTaskType.Greenfield:
      return true;
    default: {
      const unhandled: never = reference;
      throw new Error(`Unhandled code task reference: ${String(unhandled)}`);
    }
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A candidate must be able to take it before it goes out: a code assessment
// needs its brief written, plus the starter code and grader reference its task
// type relies on; a simulation needs every scenario gap closed.
/** Why a role assessment's content can't be made active yet, or null when it can. */
export function findRoleAssessmentContentPublishBlocker({
  kind,
  body,
  exercises,
  timeLimitMinutes,
  codeTaskType,
  codeTaskReference,
  templateRepositoryFullName,
}: FindRoleAssessmentContentPublishBlockerInput): string | null {
  switch (kind) {
    case AssessmentKind.Code: {
      if (body.trim() === "") return "Write the brief before making it active";
      const policy = CODE_TASK_TYPE_POLICIES[resolveCodeTaskType(codeTaskType)];
      if (
        policy.needsTemplateRepository &&
        templateRepositoryFullName === null
      ) {
        return `Pick a template repository before making it active: "${policy.label}" starts from existing code`;
      }
      if (
        policy.needsReference &&
        (codeTaskReference === null ||
          !isCodeTaskReferenceComplete(codeTaskReference))
      ) {
        return "Fill in the grader reference before making it active";
      }
      return null;
    }
    case AssessmentKind.Simulation: {
      if (exercises === null || timeLimitMinutes === null) {
        return "Pick a scenario and a time limit before making it active";
      }
      const [firstGap] = exercises.flatMap((exercise) =>
        listSimulationExerciseGaps({ exercise, timeLimitMinutes }),
      );
      return firstGap === undefined
        ? null
        : SIMULATION_SCENARIO_GAP_MESSAGES[firstGap];
    }
    default: {
      const unhandled: never = kind;
      throw new Error(`Unhandled assessment kind: ${String(unhandled)}`);
    }
  }
}
