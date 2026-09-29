// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Split items into consecutive batches of at most `size`, preserving order. */
export function splitIntoBatches<TItem>(
  items: TItem[],
  size: number,
): TItem[][] {
  return Array.from(
    { length: Math.ceil(items.length / size) },
    (_, batchIndex) => items.slice(batchIndex * size, (batchIndex + 1) * size),
  );
}
