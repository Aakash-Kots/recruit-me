import { AnimatedShinyText } from "@/shadcn-components/animated-shiny-text";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgentStatusLineProps = {
  /** What the session is doing right now, already in the candidate's words. */
  copy: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Mounted only while a turn is open, so there is never a glyph left spinning
// over a conversation that has finished.
/** The one plain-language line saying what this session is doing. */
export function AgentStatusLine({ copy }: AgentStatusLineProps) {
  return (
    <p role="status" aria-live="polite" className="px-4 pb-2 text-xs">
      {/* The shimmer sweeps the words themselves; the primitive's centering is
          undone because this line sits above a left-aligned composer. */}
      <AnimatedShinyText className="mx-0 max-w-none">{copy}</AnimatedShinyText>
    </p>
  );
}
