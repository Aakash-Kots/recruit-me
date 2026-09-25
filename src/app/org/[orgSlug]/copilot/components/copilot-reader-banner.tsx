import { Eye } from "@phosphor-icons/react/ssr";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotReaderBannerProps = {
  /** Null when the author's account is gone. */
  authorName: string | null;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Stands in for the composer when a manager reads a member's thread. */
export function CopilotReaderBanner({ authorName }: CopilotReaderBannerProps) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-border bg-muted px-4 py-3 text-sm text-muted-foreground">
      <Eye className="size-4 shrink-0" />
      <p>
        You are reading {authorName ?? "a former member"}&apos;s chat. Only its
        author can send messages here.
      </p>
    </div>
  );
}
