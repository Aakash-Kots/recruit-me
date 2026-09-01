import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder matching the two overview cards while the session resolves. */
export default function DashboardLoading() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}
