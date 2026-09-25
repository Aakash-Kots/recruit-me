import { ArrowRight, Sparkle } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { buildCopilotRoute } from "@/lib/helpers/routes/build-org-route";
import type { CopilotEntityRef } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotContextPillProps = {
  orgSlug: string;
  /** The records to pin; the copilot page re-resolves them against the workspace. */
  focus: CopilotEntityRef[];
  /** What the pill names, e.g. the candidate an assessment belongs to. */
  subjectLabel: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A link rather than an in-page chat: the copilot page opens with these records
// pinned as chips, and nothing is sent until the recruiter asks.
/** A floating pill that opens Copilot with the current page's records pinned. */
export function CopilotContextPill({
  orgSlug,
  focus,
  subjectLabel,
}: CopilotContextPillProps) {
  return (
    <Link
      href={buildCopilotRoute({ slug: orgSlug, focus })}
      className="fixed bottom-6 left-1/2 z-40 flex max-w-[calc(100%-2rem)] -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-4 py-2 text-sm font-medium shadow-lg hover:bg-accent"
    >
      <Sparkle className="shrink-0 text-primary" weight="fill" />
      <span className="sm:hidden">Ask Copilot</span>
      <span className="hidden truncate sm:inline">
        Ask Copilot about {subjectLabel}
      </span>
      <ArrowRight className="shrink-0 text-muted-foreground" />
    </Link>
  );
}
