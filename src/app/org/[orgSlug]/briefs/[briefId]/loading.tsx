import { Skeleton } from "@/shadcn-components/skeleton";
import { ListBox } from "@/shared-components/list-box";
import { SkeletonRows } from "@/shared-components/skeleton-rows";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the brief editor's header, form boxes and preview while the brief loads. */
export default function BriefLoading() {
  return (
    <div
      aria-busy="true"
      className="mx-auto flex w-full max-w-6xl flex-col gap-6"
    >
      <span className="sr-only">Loading</span>

      <div className="border-border flex items-center gap-3 border-b pb-4">
        <Skeleton aria-hidden className="h-7 w-64 rounded-sm motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-8 w-20 rounded-full motion-reduce:animate-none" />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <ListBox>
            <div className="flex flex-col gap-4 p-4">
              <Skeleton aria-hidden className="h-9 w-full rounded-md motion-reduce:animate-none" />
              <Skeleton aria-hidden className="h-80 w-full rounded-md motion-reduce:animate-none" />
              <Skeleton aria-hidden className="h-9 w-full rounded-md motion-reduce:animate-none" />
            </div>
          </ListBox>
          <SkeletonRows
            rowCount={3}
            hasAvatar={false}
            hasTrailingLabel={false}
            hasHeader
          />
        </div>

        <ListBox>
          <div className="flex flex-col gap-3 p-4">
            <Skeleton aria-hidden className="h-2.5 w-24 rounded-sm motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-5 w-3/5 rounded-sm motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-40 w-full rounded-md motion-reduce:animate-none" />
          </div>
        </ListBox>
      </div>
    </div>
  );
}
