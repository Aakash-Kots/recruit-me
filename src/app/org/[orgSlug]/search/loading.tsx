import { SearchCommandsBox } from "@/app/org/[orgSlug]/search/components/search-commands-box";
import { Skeleton } from "@/shadcn-components/skeleton";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SearchQueryBarSkeleton() {
  return (
    <div className="flex items-stretch gap-2">
      <Skeleton aria-hidden className="h-10 min-w-0 flex-1 rounded-md motion-reduce:animate-none" />
      <Skeleton aria-hidden className="h-10 w-24 shrink-0 rounded-full motion-reduce:animate-none" />
    </div>
  );
}

function SearchResultsSkeleton() {
  return (
    <div className="border-border flex flex-col items-center gap-2 rounded-md border border-dashed px-6 py-9">
      <Skeleton aria-hidden className="mb-1 size-6 rounded-sm motion-reduce:animate-none" />
      <Skeleton aria-hidden className="h-4 w-40 rounded-sm motion-reduce:animate-none" />
      <Skeleton aria-hidden className="h-3 w-72 max-w-full rounded-sm motion-reduce:animate-none" />
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <Skeleton aria-hidden className="h-7 w-48 rounded-full motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-7 w-40 rounded-full motion-reduce:animate-none" />
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The header and the commands aside are static, so they paint for real and only the terminal waits.
/** Placeholder shaped like the Search header, the query bar, the results area and the commands aside. */
export default function SearchLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <PageHeader title="Search" />
      <div className="grid w-full gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <SearchQueryBarSkeleton />
          <SearchResultsSkeleton />
        </div>
        <aside>
          <SearchCommandsBox />
        </aside>
      </div>
    </div>
  );
}
