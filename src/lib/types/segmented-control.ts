import type { Icon } from "@phosphor-icons/react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One option in a segmented control, with an optional leading icon and trailing count. */
export type SegmentedControlOption<T extends string> = {
  value: T;
  label: string;
  icon?: Icon;
  count?: number;
};
