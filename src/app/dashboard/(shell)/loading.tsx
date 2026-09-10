import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder matching the profile's stacked cards while the session resolves. */
export default function DashboardLoading() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Skeleton className="h-40 w-full rounded-xl" />
      <Skeleton className="h-32 w-full rounded-xl" />
      <Skeleton className="h-48 w-full rounded-xl" />
    </div>
  );
}
