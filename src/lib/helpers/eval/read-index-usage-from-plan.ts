// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The key Postgres names a scanned relation's index under, in every plan node
// that has one. Matching on this rather than on "Node Type" keeps the check
// working across Index Scan, Index Only Scan, and Bitmap Index Scan.
const PLAN_INDEX_NAME_KEY = "Index Name";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether an unknown value is a walkable plain object. */
function isPlanNode(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// EXPLAIN (FORMAT JSON) nests sub-plans under several different keys — Plans,
// Plan, and the outer array — so the walk is structural rather than a path.
/** Depth-first search for an "Index Name" matching the target, anywhere in the tree. */
function containsIndexName(node: unknown, indexName: string): boolean {
  if (Array.isArray(node)) {
    return node.some((child) => containsIndexName(child, indexName));
  }

  if (!isPlanNode(node)) return false;

  if (node[PLAN_INDEX_NAME_KEY] === indexName) return true;

  return Object.values(node).some((child) =>
    containsIndexName(child, indexName),
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// This is what makes the recall check non-vacuous on a small corpus. Postgres
// will not choose an HNSW scan on a handful of rows, so without it "recall@10 =
// 1.000" cannot be told apart from a sequential scan agreeing with itself.
/**
 * Whether a query plan actually scanned the named index. Accepts the raw
 * EXPLAIN output, parsing it when the driver handed back text rather than JSON.
 */
export function readIndexUsageFromPlan(
  plan: unknown,
  indexName: string,
): boolean {
  if (typeof plan !== "string") return containsIndexName(plan, indexName);

  try {
    return containsIndexName(JSON.parse(plan), indexName);
  } catch {
    // An unparseable plan is not evidence the index was used, and guessing
    // either way would be worse than reporting that we could not tell.
    return false;
  }
}
