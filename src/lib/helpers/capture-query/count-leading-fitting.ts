// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CountLeadingFittingInput = {
  blocks: readonly string[];
  budgetChars: number;
  maxCount: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A block is measured as JSON escapes it, since a tool result reaches the model
// serialised, and the escaped length is never shorter than the raw one.
/** The characters one block takes in a budget: its JSON-escaped length plus its newline. */
export function toFittedChars(block: string): number {
  return JSON.stringify(block).length - 2 + 1;
}

/** How many leading blocks fit a budget and a count cap. */
export function countLeadingFitting({
  blocks,
  budgetChars,
  maxCount,
}: CountLeadingFittingInput): number {
  let usedChars = 0;
  const overflowAt = blocks.findIndex((block, index) => {
    usedChars += toFittedChars(block);
    return usedChars > budgetChars || index >= maxCount;
  });
  return overflowAt === -1 ? blocks.length : overflowAt;
}
