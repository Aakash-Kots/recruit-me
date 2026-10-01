import { ASSESSMENT_SETUP_STEP_CHAPTERS } from "@/lib/constants/assessments";
import { listAssessmentSetupSteps } from "@/lib/helpers/assessments/list-assessment-setup-steps";
import type {
  AssessmentSetupChapterLayout,
  ListAssessmentSetupStepsInput,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A kind's steps are ordered so each page's are adjacent, so grouping runs of
// the same page keeps the step order intact.
/** The setup flow's pages for one kind and mode, in order, each with the steps it asks. */
export function listAssessmentSetupChapters(
  input: ListAssessmentSetupStepsInput,
): AssessmentSetupChapterLayout[] {
  return listAssessmentSetupSteps(input).reduce<AssessmentSetupChapterLayout[]>(
    (chapters, step) => {
      const chapter = ASSESSMENT_SETUP_STEP_CHAPTERS[step];
      const last = chapters.at(-1);
      if (last?.chapter === chapter) {
        return [
          ...chapters.slice(0, -1),
          { chapter, steps: [...last.steps, step] },
        ];
      }
      return [...chapters, { chapter, steps: [step] }];
    },
    [],
  );
}
