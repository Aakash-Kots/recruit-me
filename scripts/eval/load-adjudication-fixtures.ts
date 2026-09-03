import {
  BAKEOFF_FIXTURE_COUNT_TARGET,
  BAKEOFF_FIXTURES_PATH,
} from "@/lib/constants/bakeoff";
import { toAdjudicationFixture } from "@/lib/helpers/bakeoff/to-adjudication-fixture";
import { adjudicationFixtureSetSchema } from "@/lib/schemas";
import type { AdjudicationFixture } from "@/lib/types/bakeoff";

// /////////////////////////////////////////////
/* Loader */
// /////////////////////////////////////////////

/**
 * Read and validate the hand-labelled fixture set. Parsed rather than trusted: a
 * malformed bundle is a poisoned prompt every arm is scored against equally.
 */
export async function loadAdjudicationFixtures(): Promise<
  AdjudicationFixture[]
> {
  const file = Bun.file(BAKEOFF_FIXTURES_PATH);
  if (!(await file.exists())) {
    throw new Error(`Adjudication fixtures not found at ${BAKEOFF_FIXTURES_PATH}`);
  }

  const parsed = adjudicationFixtureSetSchema.safeParse(await file.json());
  if (!parsed.success) {
    // Every issue, not just the first: a hand-edited file usually has more than
    // one problem, and fixing them one run at a time is needlessly slow.
    const issues = parsed.error.issues
      .map((issue) => `  ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`${BAKEOFF_FIXTURES_PATH} is invalid:\n${issues}`);
  }

  // An unlabelled row in the graded set is a hole in the confusion matrix that
  // reads as a miss. Drafts live in the exporter's output, never in this file.
  const unlabelled = parsed.data
    .filter((fixture) => fixture.expectedVerdict === null)
    .map((fixture) => fixture.id);

  if (unlabelled.length > 0) {
    throw new Error(
      `${BAKEOFF_FIXTURES_PATH} holds ${unlabelled.length} unjudged fixture(s): ${unlabelled.join(", ")}`,
    );
  }

  const fixtures = parsed.data.flatMap((fixture) => {
    const loaded = toAdjudicationFixture(fixture);
    return loaded === null ? [] : [loaded];
  });

  // Warned rather than refused: a loader is not a policy engine, and the runner
  // is where a real run below target aborts.
  if (fixtures.length < BAKEOFF_FIXTURE_COUNT_TARGET) {
    console.warn(
      `[bakeoff] ${fixtures.length} fixture(s) against a target of ${BAKEOFF_FIXTURE_COUNT_TARGET}.`,
    );
  }

  return fixtures;
}
