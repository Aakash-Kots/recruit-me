import type { ReactNode } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StickyActionFooterProps = {
  /** Shown above the row, such as an error banner; null for none. */
  notice: ReactNode;
  /** What sits on the left, such as a Cancel button or a status line. */
  leading: ReactNode;
  /** The buttons on the right, primary last. */
  actions: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The negative margins cancel the app shell's padding so the bar spans the card's
// full width and rests on its bottom edge in a `data-layout="fill"` page.
/** A page's action bar, pinned to the bottom of the app shell card. */
export function StickyActionFooter({
  notice,
  leading,
  actions,
}: StickyActionFooterProps) {
  return (
    <div className="bg-background/85 border-border sticky bottom-0 z-10 -mx-4 mt-10 -mb-6 flex flex-col gap-3 border-t px-4 py-4 backdrop-blur sm:-mx-6 sm:px-6">
      {notice}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">{leading}</div>
        <div className="flex shrink-0 items-center justify-end gap-2">
          {actions}
        </div>
      </div>
    </div>
  );
}
