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
    `  served by    ${review.modelId}${review.providerSlug ? ` via ${review.providerSlug}` : ""}`,
  );
  console.log(`  adjudicated  ${review.adjudicatedAt.toISOString()}`);
  console.log(`  claim id     ${review.profileClaimId}`);
}

console.log("");
console.log(
  `${reviews.length} contradicted verdict(s) at evidence version ${CLAIM_EVIDENCE_VERSION}.`,
);

export {};
