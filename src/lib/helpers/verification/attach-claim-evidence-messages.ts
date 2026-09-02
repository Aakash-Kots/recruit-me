import { CLAIM_ADJUDICATION_MESSAGE_CHAR_LIMIT } from "@/lib/constants/verification";
import type {
  ClaimEvidenceBundle,
  ClaimEvidenceBundleDraft,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AttachClaimEvidenceMessagesInput = {
  draft: ClaimEvidenceBundleDraft;
  messagesByCommitId: Record<string, string>;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Fill in the exemplar commit messages the corpus deliberately omits. A commit
 * whose message could not be read is dropped rather than shown blank, so the
 * model is never asked to cite something it cannot see.
 */
export function attachClaimEvidenceMessages(
  input: AttachClaimEvidenceMessagesInput,
): ClaimEvidenceBundle {
  const commits = input.draft.commits.flatMap((commit) => {
    const message = input.messagesByCommitId[commit.githubCommitId];
    if (message === undefined) return [];

    return [
      {
        ...commit,
        message: message
          .trim()
          .slice(0, CLAIM_ADJUDICATION_MESSAGE_CHAR_LIMIT),
      },
    ];
  });

  // Renumbered after the drop so the numbers stay contiguous: the model picks
  // from a range, and a gap in it invites a citation of something absent.
  return {
    ...input.draft,
    commits: commits.map((commit, index) => ({
      ...commit,
      number: index + 1,
    })),
  };
}
