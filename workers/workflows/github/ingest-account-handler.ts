import type { GetStepTools } from "inngest";
import {
  INNGEST_EVENT_CHUNKS_EMBED,
  INNGEST_EVENT_CLAIMS_VERIFY,
} from "@/lib/constants/inngest-events";
import { GithubSyncStatus } from "@/lib/enums/github";
import { hasIngestWork } from "@/lib/helpers/candidate-profile/has-ingest-work";
import { batchRepositoriesForCommitSync } from "@/lib/helpers/github/batch-repositories-for-commit-sync";
import type { GithubAccountIngestEvent } from "@/lib/schemas";
import { executeSummarizeIngestSourcesActivity } from "../../activities/candidate-profile/summarize-ingest-sources";
import { executeApplyExclusionsActivity } from "../../activities/github/apply-exclusions";
import { executeMarkSyncStatusActivity } from "../../activities/github/mark-sync-status";
import { executeStartSyncActivity } from "../../activities/github/start-sync";
import { executeSyncRepositoriesActivity } from "../../activities/github/sync-repositories";
import { executeSyncRepositoryCommitsActivity } from "../../activities/github/sync-repository-commits";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Deliberately omits `event.name`: the signup and import lanes trigger on two
// different event names, and a type pinned to one literal would reject the other.
/** The `{ event, step }` shape the shared handler needs, independent of which lane called it. */
export type IngestAccountRunContext = {
  event: { id: string; data: GithubAccountIngestEvent };
  step: GetStepTools<typeof inngest>;
};

/** The `{ event, step }` shape the shared `onFailure` hook needs, independent of which lane called it. */
export type IngestAccountFailureContext = {
  event: {
    data: {
      event: { data: GithubAccountIngestEvent };
      error: { message: string };
    };
  };
  step: GetStepTools<typeof inngest>;
};

// /////////////////////////////////////////////
/* Handler */
// /////////////////////////////////////////////

/** Ingest a candidate's GitHub repositories, languages, and authored commits. */
export async function runIngestAccountHandler({
  event,
  step,
}: IngestAccountRunContext) {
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

  const sources = await step.run("plan-downstream", () =>
    executeSummarizeIngestSourcesActivity({ candidateProfileId }),
  );

  // No claims means no verdicts, so a run would hold a slot in a shared lane
  // to adjudicate nothing.
  const skippedClaimVerification = !sources.hasClaims;
  // A sync that stored no repositories still has to re-embed if anything is
  // left to prune, or stale chunks keep serving.
  const skippedChunkEmbedding =
    repositories.repositoryCount === 0 && !hasIngestWork(sources);

  // Guarded separately because each skips on its own evidence; Inngest
  // memoizes by step id, so an absent step replays as absent.
  if (!skippedChunkEmbedding) {
    await step.sendEvent("trigger-chunk-embedding", {
      id: `chunks-embed-${candidateProfileId}-${event.id}`,
      name: INNGEST_EVENT_CHUNKS_EMBED,
      data: { candidateProfileId },
    });
  }

  if (!skippedClaimVerification) {
    // Keyed on the triggering event, not the candidate: two distinct syncs
    // must both re-verify, and only a retried tail collapses.
    await step.sendEvent("trigger-claim-verification", {
      id: `claims-verify-${candidateProfileId}-${event.id}`,
      name: INNGEST_EVENT_CLAIMS_VERIFY,
      data: { candidateProfileId },
    });
  }

  return {
    repositoryCount: repositories.repositoryCount,
    commitSyncedRepositoryCount: repositories.targets.length,
    excludedCommitCount: exclusions.excludedCommitCount,
    wasTruncated: repositories.wasTruncated,
    privateSkippedCount: repositories.privateSkippedCount,
    // Reported rather than silent: a skipped fan-out is indistinguishable
    // from a lost event otherwise.
    skippedClaimVerification,
    skippedChunkEmbedding,
  };
}

/** Mark a run's candidate profile failed once all retries are exhausted. */
export async function handleIngestAccountFailure({
  event,
  step,
}: IngestAccountFailureContext) {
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
}
