"use client";

import { SimulationSpeaker } from "@/lib/enums/simulations";
import type { SimulationCaptionLine } from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationCaptionsProps = {
  callerName: string;
  captions: readonly SimulationCaptionLine[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const VISIBLE_CAPTION_LINES = 3;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A candidate's call captions only the caller: they know what they said, and
// showing it back invites reading their own words instead of listening. A Test
// call captions both sides, so the recruiter can check what the model heard.
/** The last few spoken lines, read out to screen readers as they arrive. */
export function SimulationCaptions({
  callerName,
  captions,
}: SimulationCaptionsProps) {
  const recent = captions.slice(-VISIBLE_CAPTION_LINES);

  return (
    <div
      aria-live="polite"
      aria-label={`What ${callerName} says`}
      className="bg-muted/50 flex min-h-20 flex-col justify-end gap-1.5 rounded-lg px-3 py-2.5"
    >
      {recent.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Captions appear when {callerName} speaks.
        </p>
      ) : (
        recent.map((line, index) => (
          <p
            key={line.id}
            className={
              index === recent.length - 1
                ? "text-sm text-pretty"
                : "text-muted-foreground text-sm text-pretty"
            }
          >
            {line.speaker === SimulationSpeaker.Candidate ? (
              <span className="text-muted-foreground font-medium">You: </span>
            ) : null}
            {line.text}
          </p>
        ))
      )}
    </div>
  );
}
