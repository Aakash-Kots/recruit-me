import type { CallLinkSummary } from "@/lib/types/calls";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Matches the order `listCallLinks` reads them in, so a link saved or promoted
// in the browser lands where a reload would put it.
/** The workspace's meeting links with the default first, then by name. */
export function orderCallLinks(
  callLinks: CallLinkSummary[],
): CallLinkSummary[] {
  return [...callLinks].sort((left, right) =>
    left.isDefault === right.isDefault
      ? left.label.localeCompare(right.label)
      : Number(right.isDefault) - Number(left.isDefault),
  );
}
