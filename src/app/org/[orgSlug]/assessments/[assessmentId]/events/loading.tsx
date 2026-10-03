import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { cn } from "@/lib/helpers/common/cn";
import { Skeleton } from "@/shadcn-components/skeleton";
import { ListBox, ListBoxHeader } from "@/shared-components/list-box";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STREAM_SEGMENT_COUNT = 3;

const KIND_CHIP_COUNT = 6;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function EventFilterBarSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <div className="border-border flex w-fit max-w-full rounded-md border">
        {Array.from({ length: STREAM_SEGMENT_COUNT }, (_, index) => (
          <div key={index} className="px-3 py-2">
            <Skeleton
              aria-hidden
              className="h-3.5 w-16 rounded-sm motion-reduce:animate-none"
            />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: KIND_CHIP_COUNT }, (_, index) => (
          <Skeleton
            key={index}
            aria-hidden
            className="h-6 w-28 rounded-full motion-reduce:animate-none"
          />
        ))}
      </div>
    </div>
  );
}

function EventLogSkeleton() {
  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
        <Skeleton
          aria-hidden
          className="h-3.5 w-44 rounded-sm motion-reduce:animate-none"
        />
        <Skeleton
          aria-hidden
          className="ml-auto h-3 w-24 rounded-sm motion-reduce:animate-none"
        />
      </ListBoxHeader>
      <div className="bg-muted/50 flex flex-col px-4 pt-3 pb-3.5">
        {[
          "w-4/5",
          "w-3/5",
          "w-2/3",
          "w-1/2",
          "w-3/4",
          "w-2/5",
          "w-3/5",
          "w-1/2",
        ].map((width, index) => (
          <div key={index} className="flex h-7 items-center">
            <Skeleton
              aria-hidden
              className={cn("h-3 rounded-sm motion-reduce:animate-none", width)}
            />
          </div>
        ))}
      </div>
    </ListBox>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The title is static, so it paints for real; the candidate and brief line waits with the log.
/** Placeholder shaped like the events header, the stream and kind filters and the terminal log. */
export default function CaptureEventsLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <PageHeader
        title="Capture events"
        meta={
          <div className="flex flex-col gap-1.5 pt-1">
            <Skeleton
              aria-hidden
              className="h-3.5 w-64 rounded-sm motion-reduce:animate-none"
            />
            <Skeleton
              aria-hidden
              className="h-3 w-48 rounded-sm motion-reduce:animate-none"
            />
          </div>
        }
      />
      <EventFilterBarSkeleton />
      <EventLogSkeleton />
    </div>
  );
}
