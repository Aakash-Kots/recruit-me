import {
  CAPTURE_COMMIT_NAMESPACE,
  CAPTURE_PROJECTOR_VERSION,
} from "@/lib/constants/capture";
import { isCountedCandidateCommit } from "@/lib/helpers/assessments/commit-filters";
import { toCaptureRowId } from "@/lib/helpers/capture/to-capture-ids";
import type {
  CaptureCommitRow,
  ProjectedRepositoryCommit,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProjectCommitsInput = {
  scopeId: string;
  commits: readonly ProjectedRepositoryCommit[];
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Keyed by scope as well as sha, so a retake pushing the same commit to a second
// repository gets a row of its own.
/** One commit row per counted candidate commit of the scope's repository. */
export function projectCommits({
  scopeId,
  commits,
}: ProjectCommitsInput): Promise<CaptureCommitRow[]> {
  return Promise.all(
    commits.filter(isCountedCandidateCommit).map(
      async (commit): Promise<CaptureCommitRow> => ({
        id: await toCaptureRowId({
          namespace: CAPTURE_COMMIT_NAMESPACE,
          parts: [scopeId, commit.sha],
        }),
        scopeId,
        projectorVersion: CAPTURE_PROJECTOR_VERSION,
        sha: commit.sha,
        message: commit.message,
        authoredAt: commit.authoredAt,
        committedAt: commit.committedAt,
        linesAdded: commit.additions,
        linesRemoved: commit.deletions,
        filesChanged: commit.changedFileCount,
        afterDeadline: commit.afterDeadline,
      }),
    ),
  );
}
