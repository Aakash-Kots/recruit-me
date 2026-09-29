import { cn } from "@/lib/helpers/common/cn";
import { Separator } from "@/shadcn-components/separator";
import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** The top bar's sidebar toggle, recent-chat pills and History button as placeholders. */
function CopilotHeaderSkeleton() {
  return (
    <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border pr-4 pl-3">
      <Skeleton aria-hidden className="size-7 shrink-0 rounded-md motion-reduce:animate-none" />
      <Separator orientation="vertical" className="-ml-1.5 data-[orientation=vertical]:h-4" />
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
        {["w-28", "w-36", "w-24"].map((width) => (
          <Skeleton
            key={width}
            aria-hidden
            className={cn("h-7 shrink rounded-full motion-reduce:animate-none", width)}
          />
        ))}
      </div>
      <Skeleton aria-hidden className="size-8 shrink-0 rounded-md motion-reduce:animate-none" />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Carries CopilotPanel's root attributes and heights, so the shell drops its
// header and bleeds the card exactly as it will for the loaded page.
/** Placeholder shaped like the copilot canvas: its tab bar, the greeting and the composer. */
export function CopilotPanelSkeleton() {
  return (
    <div
      aria-busy="true"
      data-layout="full-bleed"
      data-shell-header="hidden"
      className="flex h-svh flex-col md:h-[calc(100svh-1rem-2px)]"
    >
      <span className="sr-only">Loading</span>
      <div className="flex h-full min-h-0 flex-col">
        <CopilotHeaderSkeleton />
        <div className="flex min-h-0 flex-1 flex-col justify-end px-4 pt-6 pb-5 sm:px-6">
          <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-2">
            <Skeleton aria-hidden className="h-8 w-64 rounded-sm motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-4 w-80 max-w-full rounded-sm motion-reduce:animate-none" />
          </div>
        </div>
        <div className="mx-auto w-full max-w-3xl px-4 pb-4 sm:px-6">
          <Skeleton aria-hidden className="h-17.5 w-full rounded-xl motion-reduce:animate-none" />
        </div>
        <div className="min-h-0 flex-1 px-4 pt-1 pb-6 sm:px-6" />
      </div>
    </div>
  );
}
