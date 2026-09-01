import { applyCommitExclusions } from "@/server/services/github/apply-commit-exclusions";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ApplyExclusionsActivityInput = {
  githubAccountId: string;
};

type ApplyExclusionsActivityResult = {
  excludedCommitCount: number;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Re-run the anti-gaming rules over the account's stored commits. */
export async function executeApplyExclusionsActivity(
  input: ApplyExclusionsActivityInput,
): Promise<ApplyExclusionsActivityResult> {
  try {
    const excludedCommitCount = await applyCommitExclusions({
      githubAccountId: input.githubAccountId,
    });
    return { excludedCommitCount };
  } catch (error) {
    throw toInngestError(error);
  }
}
