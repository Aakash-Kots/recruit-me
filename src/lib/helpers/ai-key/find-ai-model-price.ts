import type { AiModelPrice } from "@/lib/types/ai-keys";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindAiModelPriceInput = {
  prices: Readonly<Record<string, AiModelPrice>>;
  model: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// `-20251001` or `-2025-08-07`: a dated pin of a listed model. Anything looser
// would price an unlisted sibling (`claude-opus-5-5`) as its parent.
const DATED_SNAPSHOT_SUFFIX = /^-(\d{8}|\d{4}-\d{2}-\d{2})$/;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The table doubles as the model allowlist: an unpriced model cannot be metered,
// so the proxy refuses it rather than letting it through free.
/** A model's price by exact id or a dated snapshot of one, or null when unpriced. */
export function findAiModelPrice({
  prices,
  model,
}: FindAiModelPriceInput): AiModelPrice | null {
  const exact = prices[model];
  if (exact !== undefined) return exact;

  const base = Object.keys(prices).find(
    (id) =>
      model.startsWith(id) &&
      DATED_SNAPSHOT_SUFFIX.test(model.slice(id.length)),
  );
  return base === undefined ? null : (prices[base] ?? null);
}
