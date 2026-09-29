import { Skeleton } from "@/shadcn-components/skeleton";
import { EntryFrame } from "@/shared-components/entry-frame";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the "Join workspace" heading, the role and signed-in lines, and the join button while the link loads. */
export default function JoinLinkLoading() {
  return (
    <EntryFrame>
      <div aria-busy="true" className="flex w-full flex-col items-center gap-4">
        <span className="sr-only">Loading</span>
        <Skeleton aria-hidden className="h-7 w-56 max-w-full motion-reduce:animate-none" />
        <div className="border-border bg-muted/50 dark:bg-card flex w-full flex-col gap-4 rounded-md border p-4.5">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Skeleton aria-hidden className="h-4 w-8 rounded-sm motion-reduce:animate-none" />
              <Skeleton aria-hidden className="h-5 w-16 rounded-full motion-reduce:animate-none" />
            </div>
            <Skeleton aria-hidden className="h-4 w-3/4 rounded-sm motion-reduce:animate-none" />
          </div>
          <Skeleton aria-hidden className="h-9.5 w-full rounded-full motion-reduce:animate-none" />
        </div>
      </div>
    </EntryFrame>
  );
}
