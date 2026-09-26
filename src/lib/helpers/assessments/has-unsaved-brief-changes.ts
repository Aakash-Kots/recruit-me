import { toTimedBriefFields } from "@/lib/helpers/assessments/to-timed-brief-fields";
import type {
  AssessmentBriefDetail,
  BriefEditorDraft,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type HasUnsavedBriefChangesInput = {
  saved: AssessmentBriefDetail;
  draft: BriefEditorDraft;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Normalised the way the save schema is, so whitespace the server trims away
// never reads as an edit that saving would keep.
/** Whether the editor holds values that differ from the saved brief. */
export function hasUnsavedBriefChanges({
  saved,
  draft,
}: HasUnsavedBriefChangesInput): boolean {
  const { brief } = saved;
  const isStackUnchanged =
    draft.stackTags.length === brief.stackTags.length &&
    draft.stackTags.every((tag, index) => tag === brief.stackTags[index]);
  const timed = toTimedBriefFields(draft);

  return !(
    draft.title.trim() === brief.title &&
    draft.body === saved.body &&
    Number(draft.expectedHours) === brief.expectedHours &&
    Number(draft.deadlineDays) === brief.deadlineDays &&
    draft.environment === brief.environment &&
    draft.format === brief.format &&
    timed.timeLimitMinutes === brief.timeLimitMinutes &&
    timed.startWindowHours === brief.startWindowHours &&
    isStackUnchanged &&
    draft.templateRepositoryFullName.trim() ===
      (brief.templateRepositoryFullName ?? "")
  );
}
