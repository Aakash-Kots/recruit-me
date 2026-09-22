// Composes production's triage request and settle rule rather than calling
// adjudicateClaim, which would fall through to a paid completion on every defer.
// A settle is the only thing measured: a defer costs what production pays today.
import {
  BAKEOFF_CHARACTERS_PER_TOKEN,
  BAKEOFF_CONFIRM_FLAG,
  BAKEOFF_FIXTURE_COUNT_TARGET,
  BAKEOFF_FIXTURES_FLAG,
} from "@/lib/constants/bakeoff";
import { MODEL_CLAIM_TRIAGE } from "@/lib/constants/models";
import { OPENROUTER_NANO_USD_PER_CREDIT } from "@/lib/constants/openrouter";
import { CLAIM_TRIAGE_SETTLE_MIN_PROBABILITY } from "@/lib/constants/verification";
import { LlmCallStage } from "@/lib/enums/ai";
import { readArgvFlag } from "@/lib/helpers/common/read-argv-flag";
import { buildClaimTriageRequest } from "@/lib/helpers/verification/build-claim-adjudication-messages";
import { readClaimTriageSettlement } from "@/lib/helpers/verification/read-claim-triage-settlement";
import { createChoiceDecision } from "@/server/ai/decision-completion";
import { loadAdjudicationFixtures } from "./load-adjudication-fixtures";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Print a distribution most likely first, as `verdict=0.93`. */
function formatProbabilities(probabilities: Record<string, number>): string {
  return Object.entries(probabilities)
    .toSorted(([, left], [, right]) => right - left)
    .map(([option, probability]) => `${option}=${probability.toFixed(2)}`)
    .join(" ");
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const isConfirmed = process.argv.includes(BAKEOFF_CONFIRM_FLAG);

const fixtureCapRaw = readArgvFlag(process.argv, BAKEOFF_FIXTURES_FLAG);
const fixtureCap = fixtureCapRaw === null ? null : Number(fixtureCapRaw);

if (fixtureCap !== null && (!Number.isInteger(fixtureCap) || fixtureCap < 1)) {
  console.log("");
  console.log(`${BAKEOFF_FIXTURES_FLAG} takes a whole number of fixtures, at least one.`);
  process.exit(1);
}

const allFixtures = await loadAdjudicationFixtures();
const fixtures =
  fixtureCap === null ? allFixtures : allFixtures.slice(0, fixtureCap);

if (fixtures.length === 0) {
  console.log("");
  console.log("Nothing to run: the fixture set is empty.");
  process.exit(0);
}

const requests = fixtures.map((fixture) => buildClaimTriageRequest(fixture));
const estimatedInputTokens = Math.ceil(
  requests.reduce(
    (total, request) =>
      total + request.state.length + JSON.stringify(request.question).length,
    0,
  ) / BAKEOFF_CHARACTERS_PER_TOKEN,
);

console.log("");
console.log(
  `Triage bake-off — ${MODEL_CLAIM_TRIAGE}, ${fixtures.length} fixture(s) of a ${BAKEOFF_FIXTURE_COUNT_TARGET} target, settling at p >= ${CLAIM_TRIAGE_SETTLE_MIN_PROBABILITY}.`,
);
console.log(
  `About ${estimatedInputTokens.toLocaleString()} input tokens; output is not billed.`,
);

if (!isConfirmed) {
  console.log("");
  console.log(`Nothing was spent. Re-run with ${BAKEOFF_CONFIRM_FLAG} to call the model.`);
  console.log("");
  process.exit(0);
}

console.log("");

let answeredCount = 0;
let settledCount = 0;
let wrongSettleCount = 0;
let acceptablePickCount = 0;
let totalCostNanoUsd = 0;

for (const [fixtureIndex, fixture] of fixtures.entries()) {
  const request = requests[fixtureIndex];
  if (request === undefined) continue;

  const label = `  ${fixtureIndex + 1}/${fixtures.length}  ${fixture.id}`;
  const decision = await createChoiceDecision({
    model: MODEL_CLAIM_TRIAGE,
    stage: LlmCallStage.ModelBakeoff,
    ...request,
  }).catch((error: unknown) => {
    const reason = error instanceof Error ? error.message : String(error);
    console.log(`${label}\n      failed: ${reason}`);
    return null;
  });
  if (decision === null) continue;

  answeredCount += 1;
  totalCostNanoUsd += decision.usage.costNanoUsd ?? 0;

  const acceptable = [fixture.expectedVerdict, ...fixture.acceptableVerdicts];
  const isAcceptablePick = acceptable.some(
    (verdict) => verdict === decision.answer.choice,
  );
  if (isAcceptablePick) acceptablePickCount += 1;

  const settlement = readClaimTriageSettlement(decision.answer);
  // A settle outside the acceptable set is a verdict production would have
  // written without ever asking the adjudicator. It is the one failure here.
  const isWrongSettle =
    settlement !== null && !acceptable.includes(settlement.verdict);
  if (settlement !== null) settledCount += 1;
  if (isWrongSettle) wrongSettleCount += 1;

  const outcome =
    settlement === null ? "deferred" : isWrongSettle ? "WRONG SETTLE" : "settled";
  console.log(label);
  console.log(
    `      expected ${fixture.expectedVerdict}${fixture.acceptableVerdicts.length > 0 ? ` (or ${fixture.acceptableVerdicts.join(", ")})` : ""}  →  ${outcome}`,
  );
  console.log(
    `      picked ${decision.answer.choice}, confidence ${decision.answer.confidence.toFixed(2)}: ${formatProbabilities(decision.answer.probabilities)}`,
  );
}

console.log("");
console.log(`Answered:       ${answeredCount} of ${fixtures.length}`);
console.log(
  `Acceptable pick: ${acceptablePickCount} of ${answeredCount} (informational; only settles reach production)`,
);
console.log(`Settled:        ${settledCount} of ${answeredCount}`);
console.log(`Wrong settles:  ${wrongSettleCount} (gate: 0)`);
console.log(
  `Actual cost:    $${(totalCostNanoUsd / OPENROUTER_NANO_USD_PER_CREDIT).toFixed(6)}`,
);
if (fixtures.length < BAKEOFF_FIXTURE_COUNT_TARGET) {
  console.log(
    `Below the ${BAKEOFF_FIXTURE_COUNT_TARGET}-fixture target, so a clean run rules out a bad threshold rather than proving this one.`,
  );
}
console.log("");

process.exit(wrongSettleCount > 0 || answeredCount < fixtures.length ? 1 : 0);
