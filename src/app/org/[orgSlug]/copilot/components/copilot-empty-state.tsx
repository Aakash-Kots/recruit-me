import { Sparkle } from "@phosphor-icons/react/ssr";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The greeting a new chat shows above the composer before its first message. */
export function CopilotEmptyState() {
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-center">
      <Sparkle weight="fill" className="size-8 text-primary" />
      <p className="max-w-md text-sm text-muted-foreground">
        Ask about any candidate, assessment, or role in this workspace. Copilot
        answers from the record and cites what it read.
      </p>
    </div>
  );
}
