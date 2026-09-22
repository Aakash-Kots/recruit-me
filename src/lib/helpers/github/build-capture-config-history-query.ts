import { HARNESS_CAPTURE_CONFIG_PATHS } from "@/lib/constants/harness";
import type { AssessmentCommitsQuery } from "@/lib/types/github";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildCaptureConfigHistoryQueryInput = {
  ownerLogin: string;
  repositoryName: string;
  /** A fully qualified ref such as `refs/heads/main`. */
  qualifiedRef: string;
  /** The capture settings commit every later change is measured against. */
  captureSettingsSha: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A handful is enough: only the newest post-baseline commit per path is kept, and
// a few more cover a baseline-era template commit sorting ahead of it.
const CAPTURE_CONFIG_HISTORY_DEPTH = 5;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Commit ingest carries no per-commit file list, so one path-filtered history per
// config path answers "did anything touch capture" in a single round trip. Paths
// travel as variables, and the baseline's own date comes back to filter against.
/** Build the query for the newest commits on a ref that touched a capture config path. */
export function buildCaptureConfigHistoryQuery({
  ownerLogin,
  repositoryName,
  qualifiedRef,
  captureSettingsSha,
}: BuildCaptureConfigHistoryQueryInput): AssessmentCommitsQuery {
  const pathVariables = HARNESS_CAPTURE_CONFIG_PATHS.map(
    (_, index) => `$path${index}: String!`,
  ).join(", ");
  const histories = HARNESS_CAPTURE_CONFIG_PATHS.map(
    (_, index) =>
      `path${index}: history(first: $depth, path: $path${index}) { nodes { oid committedDate } }`,
  ).join("\n          ");

  return {
    query: `query CaptureConfigHistory($owner: String!, $name: String!, $qualifiedRef: String!, $baselineSha: GitObjectID!, $depth: Int!, ${pathVariables}) {
  rateLimit { cost remaining resetAt nodeCount }
  repository(owner: $owner, name: $name) {
    baseline: object(oid: $baselineSha) { ... on Commit { committedDate } }
    ref(qualifiedName: $qualifiedRef) {
      target {
        ... on Commit {
          ${histories}
        }
      }
    }
  }
}`,
    variables: {
      owner: ownerLogin,
      name: repositoryName,
      qualifiedRef,
      baselineSha: captureSettingsSha,
      depth: CAPTURE_CONFIG_HISTORY_DEPTH,
      ...Object.fromEntries(
        HARNESS_CAPTURE_CONFIG_PATHS.map((path, index) => [
          `path${index}`,
          path,
        ]),
      ),
    },
  };
}
