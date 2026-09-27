import type { IngestedAssessmentCommit } from "@/lib/types/assessments";
import type { AssessmentCommitNode } from "@/lib/types/github";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToAssessmentCommitInput = {
  node: AssessmentCommitNode;
  candidateGithubLogin: string;
  /** Whether the push that brought this commit arrived after a timed deadline. */
  isAfterDeadline: boolean;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Never returns null: every commit on a walked ref is stored and marked, so a
// disputed metric can be shown what it counted and what it left out. `isBaseline`
// is false here because it is a property of a commit's position in the history,
// which one node cannot know.
/** Map one GraphQL commit node to a row, marking authorship and merges. */
export function toAssessmentCommit({
  node,
  candidateGithubLogin,
  isAfterDeadline,
}: ToAssessmentCommitInput): IngestedAssessmentCommit {
  const authorLogin = node.author?.user?.login ?? null;

  return {
    sha: node.oid,
    message: node.message,
    authoredAt: new Date(node.authoredDate),
    committedAt: new Date(node.committedDate),
    additions: node.additions,
    deletions: node.deletions,
    changedFileCount: node.changedFilesIfAvailable,
    // GitHub logins are case-insensitive, and a commit whose author it cannot
    // link to an account reads as not the candidate's rather than as theirs.
    isCandidateAuthored:
      authorLogin !== null &&
      authorLogin.toLowerCase() === candidateGithubLogin.toLowerCase(),
    isBaseline: false,
    isMergeCommit: node.parents.totalCount > 1,
    isAfterDeadline,
  };
}
