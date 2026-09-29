"use client";

import { useReducedMotion } from "motion/react";
import { COPILOT_FOCUS_STARTERS } from "@/lib/constants/copilot";
import type { CopilotEntity } from "@/lib/schemas";
import { BlurFade } from "@/shadcn-components/blur-fade";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotFocusStartersProps = {
  /** The record a deep link pinned, whose starters ask about it by name. */
  pinnedEntity: CopilotEntity | null;
  onPickStarter: (question: string) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The pinned record's suggested questions under a new chat's composer, each sent as-is on click. */
export function CopilotFocusStarters({
  pinnedEntity,
  onPickStarter,
}: CopilotFocusStartersProps) {
  const prefersReducedMotion = useReducedMotion();
  const starters =
    pinnedEntity === null ? [] : COPILOT_FOCUS_STARTERS[pinnedEntity.kind];
  if (starters.length === 0) return null;

  const content = (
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

  if (prefersReducedMotion) return content;
  return (
    <BlurFade direction="up" offset={8} className="w-full">
      {content}
    </BlurFade>
  );
}
