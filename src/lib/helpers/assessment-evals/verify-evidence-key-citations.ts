import { EvidenceKeyRejection } from "@/lib/enums/assessment-evals";
import { parseEvalEvidenceKey } from "@/lib/helpers/assessment-evals/to-eval-evidence-key";
import type { EvidenceKeyCitation } from "@/lib/schemas";
import type {
  EvidenceKeyCitationVerification,
  EvidenceKeyJudgeFinding,
  RejectedEvidenceKey,
  VerifyEvidenceKeyCitationsInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type KeyCheck = {
  key: EvidenceKeyCitation;
  rejection: EvidenceKeyRejection | null;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The shown set is built from rendered rows, never parsed from candidate text, so
// a key typed inside a commit message is not shown and never survives.
/** Drop every evidence key that is malformed, was not shown, or did not resolve, and report what was dropped. */
export function verifyEvidenceKeyCitations<TKey extends string>({
  output,
  shownKeys,
  unresolvedKeys,
}: VerifyEvidenceKeyCitationsInput<TKey>): EvidenceKeyCitationVerification<TKey> {
  const check = (keys: EvidenceKeyCitation[]): KeyCheck[] =>
    keys.map((key) => ({
      key,
      rejection:
        parseEvalEvidenceKey(key) === null
          ? EvidenceKeyRejection.Malformed
          : !shownKeys.has(key)
            ? EvidenceKeyRejection.NotShown
            : unresolvedKeys.has(key)
              ? EvidenceKeyRejection.Unresolved
              : null,
    }));
  const validOf = (checks: KeyCheck[]): EvidenceKeyCitation[] =>
    checks.flatMap((entry) => (entry.rejection === null ? [entry.key] : []));

  const dimensionChecks = output.dimensions.map((dimension) => ({
    dimension,
    checks: check(dimension.citations),
  }));
  const findingChecks = (findings: EvidenceKeyJudgeFinding[]) =>
    findings.map((finding) => ({ finding, checks: check(finding.citations) }));
  const strengthChecks = findingChecks(output.strengths);
  const concernChecks = findingChecks(output.concerns);
  const keepCited = (entries: typeof strengthChecks): EvidenceKeyJudgeFinding[] =>
    entries.flatMap(({ finding, checks }) => {
      const citations = validOf(checks);
      return citations.length === 0 ? [] : [{ ...finding, citations }];
    });

  const rejected = [...dimensionChecks, ...strengthChecks, ...concernChecks]
    .flatMap(({ checks }) => checks)
    .flatMap(({ key, rejection }): RejectedEvidenceKey[] =>
      rejection === null ? [] : [{ key, reason: rejection }],
    );

  return {
    output: {
      ...output,
      dimensions: dimensionChecks.map(({ dimension, checks }) => ({
        ...dimension,
        citations: validOf(checks),
      })),
      strengths: keepCited(strengthChecks),
      concerns: keepCited(concernChecks),
    },
    rejected,
    uncitedDimensions: dimensionChecks
      .filter(({ checks }) => validOf(checks).length === 0)
      .map(({ dimension }) => dimension.key),
  };
}
