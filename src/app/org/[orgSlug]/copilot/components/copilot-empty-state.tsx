"use client";

import { type ReactNode, useSyncExternalStore } from "react";
import { useReducedMotion } from "motion/react";
import {
  COPILOT_FOCUS_STARTERS,
  COPILOT_GREETING_BY_DAYPART,
} from "@/lib/constants/copilot";
import { CopilotDaypart } from "@/lib/enums/copilot";
import type { CopilotEntity } from "@/lib/schemas";
import { BlurFade } from "@/shadcn-components/blur-fade";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotEmptyStateProps = {
  firstName: string;
  /** The record a deep link pinned, whose starters ask about it by name. */
  pinnedEntity: CopilotEntity | null;
  onPickStarter: (question: string) => void;
  /** The composer, centred between the greeting and the starters. */
  children: ReactNode;
};

type CopilotGreetingProps = {
  firstName: string;
  pinnedEntity: CopilotEntity | null;
};

type CopilotFocusStartersProps = {
  starters: readonly string[];
  onPickStarter: (question: string) => void;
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
/* Sub-components */
// /////////////////////////////////////////////

// The server has no idea of the viewer's timezone, so it renders a neutral "Hi"
// and the client swaps in the daypart once hydrated, without a mismatch.
/** "Good afternoon, Aakash" over a line naming what to ask about. */
function CopilotGreeting({ firstName, pinnedEntity }: CopilotGreetingProps) {
  const daypart = useSyncExternalStore(
    () => () => {},
    readLocalDaypart,
    () => null,
  );
  const salutation =
    daypart === null ? "Hi" : COPILOT_GREETING_BY_DAYPART[daypart];

  return (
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
}

/** The pinned record's suggested questions, each sent as-is on click. */
function CopilotFocusStarters({
  starters,
  onPickStarter,
}: CopilotFocusStartersProps) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {starters.map((question) => (
        <Button
          key={question}
          variant="outline"
          size="sm"
          className="cursor-pointer rounded-full font-normal"
          onClick={() => onPickStarter(question)}
        >
          {question}
        </Button>
      ))}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A new chat's greeting, its composer and, for a pinned record, the questions it can answer first. */
export function CopilotEmptyState({
  firstName,
  pinnedEntity,
  onPickStarter,
  children,
}: CopilotEmptyStateProps) {
  const prefersReducedMotion = useReducedMotion();
  const starters =
    pinnedEntity === null ? [] : COPILOT_FOCUS_STARTERS[pinnedEntity.kind];

  const content = (
    <div className="flex w-full flex-col items-center gap-5">
      <CopilotGreeting firstName={firstName} pinnedEntity={pinnedEntity} />
      <div className="w-full">{children}</div>
      {starters.length > 0 && (
        <CopilotFocusStarters
          starters={starters}
          onPickStarter={onPickStarter}
        />
      )}
    </div>
  );

  if (prefersReducedMotion) return content;
  return (
    <BlurFade direction="up" offset={8} className="w-full">
      {content}
    </BlurFade>
  );
}
