import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SKELETON_CARD_COUNT = 3;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the role header, its description, the tab strip and the assessment cards while the role loads. */
export default function RoleLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-4">
          <Skeleton
            aria-hidden
            className="h-7 w-64 rounded-sm motion-reduce:animate-none"
          />
          <div className="flex items-center gap-2">
            <Skeleton
              aria-hidden
              className="size-9 rounded-full motion-reduce:animate-none"
            />
            <Skeleton
              aria-hidden
              className="size-9 rounded-full motion-reduce:animate-none"
            />
            <Skeleton
              aria-hidden
              className="size-9 rounded-full motion-reduce:animate-none"
            />
          </div>
        </div>
        <Skeleton
          aria-hidden
          className="h-3 w-96 max-w-full rounded-sm motion-reduce:animate-none"
        />
        <Skeleton
          aria-hidden
          className="h-3 w-72 max-w-full rounded-sm motion-reduce:animate-none"
        />
      </div>
      <div className="border-border flex items-center gap-4 border-b px-3 pt-1 pb-2.5">
        <Skeleton
          aria-hidden
          className="h-4 w-28 rounded-sm motion-reduce:animate-none"
        />
        <Skeleton
          aria-hidden
          className="h-4 w-24 rounded-sm motion-reduce:animate-none"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: SKELETON_CARD_COUNT }, (_, index) => (
          <div
            key={index}
            className="border-border flex flex-col gap-3 rounded-xl border p-4"
          >
            <Skeleton
              aria-hidden
              className="h-4 w-40 rounded-sm motion-reduce:animate-none"
            />
            <Skeleton
              aria-hidden
              className="h-3 w-28 rounded-sm motion-reduce:animate-none"
            />
            <Skeleton
              aria-hidden
              className="mt-2 h-1.5 w-full rounded-full motion-reduce:animate-none"
            />
            <Skeleton
              aria-hidden
              className="h-6 w-20 rounded-full motion-reduce:animate-none"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
