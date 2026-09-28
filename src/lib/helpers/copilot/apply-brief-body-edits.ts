import { CopilotBriefEditError } from "@/lib/errors/copilot";
import type { ApplyBriefBodyEditsInput } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Sliced rather than `String.replace`, so a `$&` in the new text lands as
// written. A find that matches twice is refused, not guessed at.
/** The body with each edit applied in turn, each find matching exactly once. */
export function applyBriefBodyEdits({
  body,
  edits,
}: ApplyBriefBodyEditsInput): string {
  return edits.reduce((current, edit, index) => {
    const editNumber = index + 1;
    const start = current.indexOf(edit.find);
    if (start === -1) {
      throw new CopilotBriefEditError(
        `Edit ${editNumber}: its find text is not in the brief. Copy it exactly from get_role_assessment.`,
      );
    }
    if (current.indexOf(edit.find, start + 1) !== -1) {
      throw new CopilotBriefEditError(
        `Edit ${editNumber}: its find text appears more than once. Quote more of the passage so it matches once.`,
      );
    }
    return (
      current.slice(0, start) +
      edit.replace +
      current.slice(start + edit.find.length)
    );
  }, body);
}
