"use client";

import { useSyncExternalStore } from "react";
import { useReducedMotion } from "motion/react";
import { COPILOT_GREETING_BY_DAYPART } from "@/lib/constants/copilot";
import { CopilotDaypart } from "@/lib/enums/copilot";
import type { CopilotEntity } from "@/lib/schemas";
import { BlurFade } from "@/shadcn-components/blur-fade";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotGreetingProps = {
  firstName: string;
  /** The record a deep link pinned, named in the prompt line. */
  pinnedEntity: CopilotEntity | null;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The part of the viewer's local day, read from their clock. */
function readLocalDaypart(): CopilotDaypart {
  const hour = new Date().getHours();
  if (hour < 12) return CopilotDaypart.Morning;
  if (hour < 18) return CopilotDaypart.Afternoon;
  return CopilotDaypart.Evening;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The server has no idea of the viewer's timezone, so it renders a neutral "Hi"
// and the client swaps in the daypart once hydrated, without a mismatch.
/** A new chat's "Good afternoon, Aakash" over a line naming what to ask about. */
export function CopilotGreeting({
  firstName,
  pinnedEntity,
}: CopilotGreetingProps) {
  const prefersReducedMotion = useReducedMotion();
  const daypart = useSyncExternalStore(
    () => () => {},
    readLocalDaypart,
    () => null,
  );
  const salutation =
    daypart === null ? "Hi" : COPILOT_GREETING_BY_DAYPART[daypart];

  const content = (
    <div className="flex flex-col items-center gap-2 text-center">
      <h2 className="text-2xl font-semibold tracking-tight">
        {salutation}, {firstName}
      </h2>
      <p className="max-w-md text-sm text-muted-foreground">
        {pinnedEntity === null
          ? "Ask anything about your roles, candidates and assessments."
          : `Ask about ${pinnedEntity.label}.`}
      </p>
    </div>
  );

  if (prefersReducedMotion) return content;
  return (
    <BlurFade direction="up" offset={8} className="w-full">
      {content}
    </BlurFade>
  );
}
