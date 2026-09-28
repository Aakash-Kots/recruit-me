// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SwapArrayItemsInput<Item> = {
  items: readonly Item[];
  index: number;
  offset: number;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The items with the one at `index` swapped with its neighbour `offset` away, or unchanged at an edge. */
export function swapArrayItems<Item>({
  items,
  index,
  offset,
}: SwapArrayItemsInput<Item>): Item[] {
  const target = index + offset;
  const moving = items[index];
  const displaced = items[target];
  if (moving === undefined || displaced === undefined) return [...items];

  return items.map((item, position) => {
    if (position === index) return displaced;
    if (position === target) return moving;
    return item;
  });
}
