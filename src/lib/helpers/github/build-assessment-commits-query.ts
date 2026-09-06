import { ASSESSMENT_COMMIT_PAGE_SIZE } from "@/lib/constants/assessments";
import type { AssessmentCommitsQuery } from "@/lib/types/github";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildAssessmentCommitsQueryInput = {
  ownerLogin: string;
  repositoryName: string;
  /** A fully qualified ref such as `refs/heads/main`. */
  qualifiedRef: string;
  /** ISO timestamp to walk back to; null walks the whole history. */
  since: string | null;
  cursor: string | null;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// No `history(author:)` filter, unlike candidate ingestion: an assessment marks
// every commit and excludes at read time, so a disputed metric can be shown what
// it left out. Owner, name, ref, cursor and since all travel as variables rather
// than being interpolated, so a ref name can never alter the query it appears in.
/** Build one page of one ref's commit history for an assessment repository. */
export function buildAssessmentCommitsQuery({
  ownerLogin,
  repositoryName,
  qualifiedRef,
  since,
  cursor,
}: BuildAssessmentCommitsQueryInput): AssessmentCommitsQuery {
  return {
    query: `query AssessmentCommits($owner: String!, $name: String!, $qualifiedRef: String!, $pageSize: Int!, $cursor: String, $since: GitTimestamp) {
  rateLimit { cost remaining resetAt nodeCount }
  repository(owner: $owner, name: $name) {
    ref(qualifiedName: $qualifiedRef) {
      target {
        ... on Commit {
          history(first: $pageSize, after: $cursor, since: $since) {
            pageInfo { hasNextPage endCursor }
            nodes {
              oid
              message
              authoredDate
              committedDate
              additions
              deletions
              changedFilesIfAvailable
              parents { totalCount }
              author { user { login } }
            }
          }
        }
      }
    }
  }
}`,
    variables: {
      owner: ownerLogin,
      name: repositoryName,
      qualifiedRef,
      pageSize: ASSESSMENT_COMMIT_PAGE_SIZE,
      cursor,
      since,
    },
  };
}
