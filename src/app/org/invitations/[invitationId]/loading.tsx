import { Skeleton } from "@/shadcn-components/skeleton";
import { EntryFrame } from "@/shared-components/entry-frame";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the "Join workspace" heading and the invitation's accept/decline box while it loads. */
export default function InvitationLoading() {
  return (
    <EntryFrame>
      <div aria-busy="true" className="flex w-full flex-col items-center gap-4">
        <span className="sr-only">Loading</span>
        <Skeleton aria-hidden className="h-7 w-56 max-w-full motion-reduce:animate-none" />
        <div className="border-border bg-muted/50 dark:bg-card flex w-full flex-col gap-4 rounded-md border p-4.5">
          <Skeleton aria-hidden className="h-5 w-4/5 rounded-sm motion-reduce:animate-none" />
          <div className="flex items-center gap-2">
            <Skeleton aria-hidden className="h-9.5 flex-1 rounded-full motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-9.5 w-20 rounded-full motion-reduce:animate-none" />
          </div>
        </div>
      </div>
    </EntryFrame>
  );
}
