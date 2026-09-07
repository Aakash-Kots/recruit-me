// Load public GitHub logins as imported candidate profiles and start their
// ingestion. Writes no batch records and has no retry: an operator running a
// measurement sweep wants a transcript, not a resumable job.
//
// Deliberately the signup ingest lane, not the import one: the gate measurement
// this script feeds is specified at that lane's concurrency and throttle, and
// reading it on different settings would not be the number the README asks for.
import { readFile } from "node:fs/promises";
import { INNGEST_EVENT_GITHUB_ACCOUNT_INGEST } from "@/lib/constants/inngest-events";
import { GithubImportItemStatus } from "@/lib/enums/imports";
import { createImportedCandidateProfile } from "@/server/services/imports/create-imported-candidate-profile";
import { resolveImportCandidate } from "@/server/services/imports/resolve-import-candidate";
import { inngest } from "@/server/inngest";

const [fixturePath] = process.argv.slice(2);

if (fixturePath === undefined) {
  console.error("usage: bun scripts/ops/import-profiles.ts <fixture.json>");
  process.exit(1);
}

const fixture: unknown = JSON.parse(await readFile(fixturePath, "utf8"));
const logins =
  typeof fixture === "object" &&
  fixture !== null &&
  "logins" in fixture &&
  Array.isArray(fixture.logins)
    ? fixture.logins.filter(
        (login): login is string => typeof login === "string",
      )
    : [];

if (logins.length === 0) {
  console.error(`${fixturePath} lists no logins under "logins".`);
  process.exit(1);
}

let importedCount = 0;
let skippedCount = 0;
let failedCount = 0;

for (const login of logins) {
  try {
    const resolved = await resolveImportCandidate({ login });

    if (!resolved.isImportable) {
      if (resolved.outcome.status === GithubImportItemStatus.Skipped) {
        skippedCount += 1;
        console.log(
          `skipped   ${login} — already on the platform as profile ${resolved.outcome.candidateProfileId}`,
        );
        continue;
      }
      failedCount += 1;
      console.log(`failed    ${login} — ${resolved.outcome.error}`);
      continue;
    }

    // isSearchable stays false: publishing people who never signed up is a
    // decision taken deliberately, not one a loader takes.
    const candidateProfileId = await createImportedCandidateProfile({
      login: resolved.login,
      githubUserNodeId: resolved.githubUserNodeId,
      githubUserDatabaseId: resolved.githubUserDatabaseId,
      displayName: resolved.displayName,
      avatarUrl: resolved.avatarUrl,
      isSearchable: false,
    });

    await inngest.send({
      name: INNGEST_EVENT_GITHUB_ACCOUNT_INGEST,
      data: { candidateProfileId, login },
    });
    importedCount += 1;
    console.log(`imported  ${login} — profile ${candidateProfileId}`);
  } catch (error) {
    failedCount += 1;
    console.log(
      `failed    ${login} — ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

console.log("");
console.log(
  `${importedCount} imported, ${skippedCount} skipped, ${failedCount} failed, of ${logins.length} logins.`,
);
console.log(
  "Ingestion runs in the background; watch github_account.sync_status for progress.",
);
