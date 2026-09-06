// Load public GitHub logins as imported candidate profiles and start their
// ingestion. Writes no batch records and has no retry: an operator running a
// measurement sweep wants a transcript, not a resumable job.
import { readFile } from "node:fs/promises";
import { env } from "@/env";
import { INNGEST_EVENT_GITHUB_ACCOUNT_INGEST } from "@/lib/constants/inngest-events";
import { CandidateProfileOrigin } from "@/lib/enums/candidate-profile";
import { toCandidateDisplayIdentity } from "@/lib/helpers/github/to-candidate-display-identity";
import { db } from "@/server/db/client";
import { candidateProfile } from "@/server/db/schema";
import { findGithubAccountByGithubUserDatabaseId } from "@/server/services/github/find-github-account-by-github-user-database-id";
import { readPublicGithubIdentity } from "@/server/services/github/read-public-github-identity";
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
    const identity = await readPublicGithubIdentity({
      login,
      accessToken: env.GITHUB_IMPORT_TOKEN,
    });

    if (identity === null) {
      failedCount += 1;
      console.log(`failed    ${login} — no such GitHub account`);
      continue;
    }

    // Keyed on the numeric id, not the login: the same person under a renamed
    // login must read as a duplicate rather than importing twice.
    const githubUserDatabaseId = String(identity.databaseId);
    const existing = await findGithubAccountByGithubUserDatabaseId({
      githubUserDatabaseId,
    });

    if (existing !== null) {
      skippedCount += 1;
      console.log(
        `skipped   ${login} — already on the platform as profile ${existing.candidateProfileId}`,
      );
      continue;
    }

    const display = toCandidateDisplayIdentity(identity);
    // isSearchable stays false: publishing people who never signed up is a
    // decision taken deliberately, not one a loader takes.
    const [created] = await db
      .insert(candidateProfile)
      .values({
        userId: null,
        origin: CandidateProfileOrigin.Imported,
        displayName: display.displayName,
        avatarUrl: display.avatarUrl,
        isSearchable: false,
      })
      .returning({ id: candidateProfile.id });

    if (created === undefined) {
      failedCount += 1;
      console.log(`failed    ${login} — the profile insert returned no row`);
      continue;
    }

    await inngest.send({
      name: INNGEST_EVENT_GITHUB_ACCOUNT_INGEST,
      data: { candidateProfileId: created.id, login: identity.login },
    });

    importedCount += 1;
    console.log(`imported  ${login} — profile ${created.id}`);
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
