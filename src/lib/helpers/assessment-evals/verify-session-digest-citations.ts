import { classifyEvidenceKey } from "@/lib/helpers/assessment-evals/classify-evidence-key";
import type { AiCollaborationDigestItem } from "@/lib/schemas";
import type {
  RejectedEvidenceKey,
  SessionDigestCitationVerification,
  VerifySessionDigestCitationsInput,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CheckedItem = {
  item: AiCollaborationDigestItem | null;
  rejected: RejectedEvidenceKey[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_UNRESOLVED_KEYS: ReadonlySet<string> = new Set();

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Checked against the session's own shown set only: a key from another session
// is dropped here, and the judge re-resolves every surviving key against the DB.
/** Drop every digest citation its session did not show, and every item left uncited. */
export function verifySessionDigestCitations({
  digest,
  shownKeys,
}: VerifySessionDigestCitationsInput): SessionDigestCitationVerification {
  const checkItem = (item: AiCollaborationDigestItem): CheckedItem => {
    const checks = item.citations.map((key) => ({
      key,
      reason: classifyEvidenceKey({ key, shownKeys, unresolvedKeys: NO_UNRESOLVED_KEYS }),
    }));
    const citations = checks.flatMap(({ key, reason }) => (reason === null ? [key] : []));
    return {
      item: citations.length === 0 ? null : { ...item, citations },
      rejected: checks.flatMap(({ key, reason }) => (reason === null ? [] : [{ key, reason }])),
    };
  };
  const checkList = (items: AiCollaborationDigestItem[]) => items.map(checkItem);

  const lists = {
    asks: checkList(digest.asks),
    checks: checkList(digest.checks),
    overrides: checkList(digest.overrides),
    failures: checkList(digest.failures),
    injectionNotes: checkList(digest.injectionNotes),
  };
  const keptOf = (checked: CheckedItem[]): AiCollaborationDigestItem[] =>
    checked.flatMap(({ item }) => (item === null ? [] : [item]));
  const allChecked = Object.values(lists).flat();

  return {
    digest: {
      goal: digest.goal,
      asks: keptOf(lists.asks),
      checks: keptOf(lists.checks),
      overrides: keptOf(lists.overrides),
      failures: keptOf(lists.failures),
      injectionNotes: keptOf(lists.injectionNotes),
    },
    rejected: allChecked.flatMap(({ rejected }) => rejected),
    itemCount: allChecked.length,
    droppedItemCount: allChecked.filter(({ item }) => item === null).length,
  };
}
