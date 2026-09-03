// Print every contradicted verdict for hand review. A false contradiction can
// cost someone a job, so this queue is worked until the false-positive rate is
// measured and low.
import { CLAIM_EVIDENCE_VERSION } from "@/lib/constants/verification";
import { findContradictedVerdicts } from "@/server/services/verification/find-contradicted-verdicts";

const reviews = await findContradictedVerdicts({
  evidenceVersion: CLAIM_EVIDENCE_VERSION,
});

if (reviews.length === 0) {
  console.log(
    `No contradicted verdicts at evidence version ${CLAIM_EVIDENCE_VERSION}.`,
  );
  process.exit(0);
}

for (const review of reviews) {
  const citations = review.citedRepositories
    .map((citation) => citation.nameWithOwner)
    .join(", ");

  console.log("");
  console.log(`${review.candidateName} — ${review.subject}`);
  console.log(`  claim        ${review.statement}`);
  console.log(`  confidence   ${review.confidence.toFixed(2)}`);
  console.log(`  rationale    ${review.rationale}`);
  console.log(`  cited        ${citations || "no surviving repository"}`);
  console.log(`  commits      ${review.citedCommitCount}`);
  console.log(
    `  served by    ${review.modelId ?? "no model"}${review.providerSlug ? ` via ${review.providerSlug}` : ""}`,
  );
  console.log(`  adjudicated  ${review.adjudicatedAt.toISOString()}`);
  console.log(`  claim id     ${review.profileClaimId}`);
}

// Segmented rather than totalled: contradictions are not spread evenly across
// serving providers, and one provider drifting is invisible in a flat list.
const countsByServer = new Map<string, number>();
for (const review of reviews) {
  const server = `${review.modelId ?? "no model"} via ${review.providerSlug ?? "unreported provider"}`;
  countsByServer.set(server, (countsByServer.get(server) ?? 0) + 1);
}

console.log("");
console.log("Contradictions by serving model and provider:");
for (const [server, count] of [...countsByServer].sort(
  (left, right) => right[1] - left[1] || left[0].localeCompare(right[0]),
)) {
  console.log(`  ${String(count).padStart(4)}  ${server}`);
}

console.log("");
console.log(
  `${reviews.length} contradicted verdict(s) at evidence version ${CLAIM_EVIDENCE_VERSION}.`,
);

export {};
