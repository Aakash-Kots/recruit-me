// Writes a draft into the ignored runs directory and never into the checked-in
// set. A script that can overwrite hand-authored ground truth can destroy hours
// of human judgement in one keystroke, and merging into a half-labelled file
// would have to guess what to do with a row somebody already edited.
import {
  BAKEOFF_DRAFT_FILE_PREFIX,
  BAKEOFF_FIXTURE_COUNT_TARGET,
  BAKEOFF_FIXTURES_PATH,
  BAKEOFF_LIMIT_FLAG,
} from "@/lib/constants/bakeoff";
import { EVAL_RUNS_DIRECTORY } from "@/lib/constants/eval";
import { toAdjudicationFixtureDraft } from "@/lib/helpers/bakeoff/to-adjudication-fixture-draft";
import { readArgvFlag } from "@/lib/helpers/common/read-argv-flag";
import { adjudicationFixtureSetSchema } from "@/lib/schemas";
import { exportClaimEvidenceFixtures } from "@/server/services/eval/export-claim-evidence-fixtures";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Read the claim ids already labelled, so a second pass drafts new rows. */
async function readLabelledClaimIds(): Promise<string[]> {
  const file = Bun.file(BAKEOFF_FIXTURES_PATH);
  if (!(await file.exists())) return [];

  const parsed = adjudicationFixtureSetSchema.safeParse(await file.json());
  // Unreadable is not the same as empty, and drafting duplicates of rows a human
  // already judged is the one mistake this exporter can still make.
  if (!parsed.success) {
    throw new Error(
      `${BAKEOFF_FIXTURES_PATH} is invalid, so already-labelled claims cannot be excluded.`,
    );
  }

  return parsed.data.map((fixture) => fixture.claim.id);
}

/** Tally one field across the drafts, so a lopsided export is visible at once. */
function countBy(values: string[]): string {
  const counts = values.reduce<Map<string, number>>(
    (tally, value) => tally.set(value, (tally.get(value) ?? 0) + 1),
    new Map(),
  );

  return [...counts.entries()]
    .map(([value, count]) => `${value} ${count}`)
    .join(", ");
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const limitRaw = readArgvFlag(process.argv, BAKEOFF_LIMIT_FLAG);
const limit = limitRaw === null ? BAKEOFF_FIXTURE_COUNT_TARGET : Number(limitRaw);

if (!Number.isInteger(limit) || limit < 1) {
  console.log("");
  console.log(`Usage: bun run eval:fixtures -- [${BAKEOFF_LIMIT_FLAG}=<n>]`);
  process.exit(1);
}

const excludedClaimIds = await readLabelledClaimIds();
const exported = await exportClaimEvidenceFixtures({ limit, excludedClaimIds });

if (exported.length === 0) {
  console.log("");
  console.log(
    `Nothing to draft: no adjudication at the live evidence version is unlabelled. ${excludedClaimIds.length} claim(s) are already in ${BAKEOFF_FIXTURES_PATH}.`,
  );
  process.exit(0);
}

const drafts = exported.map(toAdjudicationFixtureDraft);

// Parsed before writing, so a broken draft fails here rather than at the point
// somebody has spent an hour labelling it.
const parsed = adjudicationFixtureSetSchema.safeParse(drafts);
if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
  throw new Error(`The exported drafts do not validate:\n${issues}`);
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const path = `${EVAL_RUNS_DIRECTORY}/${BAKEOFF_DRAFT_FILE_PREFIX}-${stamp}.json`;
await Bun.write(path, `${JSON.stringify(drafts, null, 2)}\n`);

console.log("");
console.log(`${drafts.length} draft(s) written to ${path}`);
console.log("");
console.log(
  `  verdicts     ${countBy(exported.map((row) => row.producedVerdict))}`,
);
console.log(
  `  claim types  ${countBy(exported.map((row) => row.claim.claimType))}`,
);
console.log(
  `  candidates   ${new Set(exported.map((row) => row.candidateProfileId)).size}`,
);
console.log("");
console.log(
  `Fill in expectedVerdict and groundTruthNote, then move finished rows into ${BAKEOFF_FIXTURES_PATH}.`,
);
console.log(
  "The checked-in set holds only labelled rows, which is why the loader refuses a draft.",
);
console.log("");

export {};
