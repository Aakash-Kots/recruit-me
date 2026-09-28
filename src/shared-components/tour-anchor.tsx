"use client";

import type { ReactNode } from "react";
import { useTourAnchor } from "@/hooks/use-tour-anchor";
import type { TourTarget } from "@/lib/enums/onboarding";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TourAnchorProps = {
  target: TourTarget;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Wraps a control, from a server or client component, as something the guided tour can spotlight. */
export function TourAnchor({ target, children }: TourAnchorProps) {
  useTourAnchor(target);

  return (
    <span data-tour={target} className="inline-flex">
      {children}
    </span>
  );
}
