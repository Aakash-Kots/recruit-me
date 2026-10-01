import { dequal } from "dequal";
import type { BriefEditorDraft } from "@/lib/types/assessments";
import type { SavedRoleAssessmentContent } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type HasUnsavedRoleAssessmentChangesInput = {
  saved: SavedRoleAssessmentContent;
  draft: BriefEditorDraft;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Normalised the way the save schema is, so whitespace the server trims away
// never reads as an edit. The scenario is compared by value: jsonb reorders keys.
/** Whether the editor holds values that differ from the saved role assessment. */
export function hasUnsavedRoleAssessmentChanges({
  saved,
  draft,
}: HasUnsavedRoleAssessmentChangesInput): boolean {
  const { roleAssessment } = saved;
  const isStackUnchanged =
    draft.stackTags.length === roleAssessment.stackTags.length &&
    draft.stackTags.every((tag, index) => tag === roleAssessment.stackTags[index]);

  return !(
    draft.title.trim() === roleAssessment.title &&
    draft.body === saved.body &&
    isStackUnchanged &&
    draft.templateRepositoryFullName.trim() ===
      (roleAssessment.templateRepositoryFullName ?? "") &&
    dequal(draft.exercises, roleAssessment.exercises)
  );
}
