import {
  GITHUB_INGEST_CONCURRENCY_LIMIT,
  GITHUB_INGEST_RETRIES,
  GITHUB_INGEST_THROTTLE_LIMIT,
} from "@/lib/constants/github";
import {
  INNGEST_EVENT_CHUNKS_EMBED,
  INNGEST_EVENT_CLAIMS_VERIFY,
  INNGEST_EVENT_GITHUB_ACCOUNT_INGEST,
} from "@/lib/constants/inngest-events";
import { GithubSyncStatus } from "@/lib/enums/github";
import { batchRepositoriesForCommitSync } from "@/lib/helpers/github/batch-repositories-for-commit-sync";
import { executeApplyExclusionsActivity } from "../../activities/github/apply-exclusions";
import { executeMarkSyncStatusActivity } from "../../activities/github/mark-sync-status";
import { executeStartSyncActivity } from "../../activities/github/start-sync";
import { executeSyncRepositoriesActivity } from "../../activities/github/sync-repositories";
import { executeSyncRepositoryCommitsActivity } from "../../activities/github/sync-repository-commits";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

/** Ingest a candidate's GitHub repositories, languages, and authored commits. */
export const ingestGithubAccountFunction = inngest.createFunction(
  {
    id: "github-ingest-account",
    retries: GITHUB_INGEST_RETRIES,
    // The event id caps resyncs at one per candidate per day, but two sends either
    // side of midnight produce two ids. This is what keeps one run in flight.
    singleton: { key: "event.data.candidateProfileId", mode: "skip" },
    concurrency: { limit: GITHUB_INGEST_CONCURRENCY_LIMIT },
    // Bounds the GraphQL request rate across candidates; concurrency alone bounds
    // parallelism, which is a different thing under a per-minute secondary limit.
    throttle: { limit: GITHUB_INGEST_THROTTLE_LIMIT, period: "1m" },
    onFailure: async ({ event, step }) => {
      const { candidateProfileId } = event.data.event.data;
      await step.run("mark-failed", () =>
        executeMarkSyncStatusActivity({
          candidateProfileId,
          status: GithubSyncStatus.Failed,
          lastSyncError: event.data.error.message,
          // Only a run still in progress may be failed. Without this guard a
          // downstream send that exhausts retries after the sync completed would
          // downgrade a good sync to failed.
          expectedCurrentStatus: GithubSyncStatus.Syncing,
        }),
      );
    },
  },
  { event: INNGEST_EVENT_GITHUB_ACCOUNT_INGEST },
  async ({ event, step }) => {
    const { candidateProfileId } = event.data;
    // A login is what says to read somebody else's public profile; without one
    // this is the candidate's own linked account.
    const source = { candidateProfileId, login: event.data.login ?? null };

    const account = await step.run("start-sync", () =>
      executeStartSyncActivity({ source }),
    );

    const repositories = await step.run("sync-repositories", () =>
      executeSyncRepositoriesActivity({
        source,
        githubAccountId: account.githubAccountId,
      }),
    );

    // Batching is a pure function of a memoized step output, which is what makes
    // this loop replay-safe. Reading the repository list from the database here
    // instead would desynchronise memoization on the next replay.
    const batches = batchRepositoriesForCommitSync(repositories.targets);

    // Sequential rather than parallel: the SDK charges two round trips per parallel
    // step, 20 concurrent queries walk into GitHub's secondary limits, and a
    // rate-limit wait in one branch would not stop the others burning quota.
    for (const batch of batches) {
      const [first] = batch;
      if (!first) continue;

      await step.run(`sync-commits-${first.githubRepoId}`, () =>
        executeSyncRepositoryCommitsActivity({
          candidateProfileId,
          viewerNodeId: account.viewerNodeId,
          viewerDatabaseId: account.viewerDatabaseId,
          repositories: batch,
          repositoriesObservedAt: repositories.observedAt,
        }),
      );
    }

    const exclusions = await step.run("apply-exclusions", () =>
      executeApplyExclusionsActivity({
        githubAccountId: account.githubAccountId,
      }),
    );

    await step.run("complete-sync", () =>
      executeMarkSyncStatusActivity({
        candidateProfileId,
        status: GithubSyncStatus.Synced,
      }),
    );

    // Keyed on the triggering event rather than the candidate: two genuinely
    // distinct syncs must both re-verify, and only a retried tail collapses.
    await step.sendEvent("trigger-downstream", [
      {
        id: `chunks-embed-${candidateProfileId}-${event.id}`,
        name: INNGEST_EVENT_CHUNKS_EMBED,
        data: { candidateProfileId },
      },
      {
        id: `claims-verify-${candidateProfileId}-${event.id}`,
        name: INNGEST_EVENT_CLAIMS_VERIFY,
        data: { candidateProfileId },
      },
    ]);

    return {
      repositoryCount: repositories.repositoryCount,
      commitSyncedRepositoryCount: repositories.targets.length,
      excludedCommitCount: exclusions.excludedCommitCount,
      wasTruncated: repositories.wasTruncated,
      privateSkippedCount: repositories.privateSkippedCount,
    };
  },
);
