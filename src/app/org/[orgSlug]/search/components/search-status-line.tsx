import {
  SEARCH_STATUS_OPENING_COPY,
  SEARCH_STATUS_STAGE_COPY,
} from "@/lib/constants/search-terminal";
import type { SearchStage } from "@/lib/enums/search-terminal";
import { AnimatedShinyText } from "@/shadcn-components/animated-shiny-text";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchStatusLineProps = {
  /** Null before the first stage frame of a run arrives. */
  activeStage: SearchStage | null;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// One sentence that rewrites in place, replacing a four-line log of vector
// counts and elapsed milliseconds. Still driven by real stage boundaries — the
// copy changes only when the server says the stage did — but the counts were
// telemetry for us, not information for the person reading the results.
//
// role="status" sits on the visible element rather than on a hidden mirror: the
// sentence changes four times per run, which is few enough to announce directly.
//
// Reduced motion is honoured in CSS rather than through useReducedMotion. This
// line is server-rendered on any direct load of a search URL, and that hook
// reads matchMedia during the client's first render — so branching on it here
// would render one thing on the server and another on hydration. With the sweep
// off, the trailing ellipsis carries "still going" on its own.
/** The single plain-language line saying what this search is doing. */
export function SearchStatusLine({ activeStage }: SearchStatusLineProps) {
  const copy =
    activeStage === null
      ? SEARCH_STATUS_OPENING_COPY
      : SEARCH_STATUS_STAGE_COPY[activeStage];

  return (
    <p role="status" aria-live="polite" className="text-muted-foreground">
      {/* The shimmer sweeps the words themselves, so there is no glyph to learn
          and nothing left spinning once the sentence is unmounted. The centering
          the primitive ships with is undone; this line is left-aligned. */}
      <AnimatedShinyText className="mx-0 max-w-none">{copy}</AnimatedShinyText>
    </p>
  );
}
