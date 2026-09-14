import type { Icon } from "@phosphor-icons/react";
import type { ListBoxTabKind } from "@/lib/enums/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A list box tab that navigates, for views held in a URL search param. */
export type ListBoxTabLinkItem = {
  kind: ListBoxTabKind.Link;
  label: string;
  count?: number;
  href: string;
  isActive: boolean;
  icon: Icon;
};

/** A list box tab that toggles client state over an already-loaded list. */
export type ListBoxTabButtonItem = {
  kind: ListBoxTabKind.Button;
  label: string;
  count?: number;
  onSelect: () => void;
  isActive: boolean;
  icon: Icon;
};

/** One tab in a list box's "N Open / N Closed" strip. */
export type ListBoxTabItem = ListBoxTabLinkItem | ListBoxTabButtonItem;
