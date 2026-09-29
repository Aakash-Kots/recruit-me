"use client";

import { createContext, useContext } from "react";
import type { CopilotEntityLinks } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Context rather than props: the Markdown `a` renderer is a module constant, so a
// new record reaching the thread re-renders its links, not every settled answer block.
/** The thread's linkable records, published by the copilot session. */
export const CopilotEntityLinksContext =
  createContext<CopilotEntityLinks | null>(null);

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

/** Read the thread's linkable records from inside the copilot session. */
export function useCopilotEntityLinks(): CopilotEntityLinks {
  const links = useContext(CopilotEntityLinksContext);
  if (links === null) {
    throw new Error(
      "useCopilotEntityLinks must be used inside CopilotEntityLinksContext",
    );
  }

  return links;
}
