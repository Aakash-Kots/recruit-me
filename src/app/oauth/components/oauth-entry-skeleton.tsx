import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like an OAuth connection page: mark, heading, one card, two buttons. */
export function OAuthEntrySkeleton() {
  return (
    <main className="bg-background flex min-h-screen justify-center px-6 pt-14 pb-10">
      <div className="flex w-full max-w-88 flex-col items-center gap-4">
        <Skeleton
          aria-hidden
          className="size-8 rounded-md motion-reduce:animate-none"
        />
        <div className="flex w-full flex-col items-center gap-2">
          <Skeleton
            aria-hidden
            className="h-7 w-56 motion-reduce:animate-none"
          />
          <Skeleton
            aria-hidden
            className="h-4 w-64 motion-reduce:animate-none"
          />
        </div>
        <Skeleton
          aria-hidden
          className="h-40 w-full rounded-md motion-reduce:animate-none"
        />
        <Skeleton
          aria-hidden
          className="h-9.5 w-full rounded-full motion-reduce:animate-none"
        />
        <Skeleton
          aria-hidden
          className="h-9 w-full rounded-full motion-reduce:animate-none"
        />
      </div>
    </main>
  );
}
