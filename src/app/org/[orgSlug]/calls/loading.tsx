import { PageHeader } from "@/shared-components/page-header";
import { SkeletonRows } from "@/shared-components/skeleton-rows";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder rows shaped like the calls list box while the workspace's calls load. */
export default function CallsLoading() {
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Calls" />
      <SkeletonRows rowCount={4} hasAvatar={false} hasTrailingLabel hasHeader />
    </div>
  );
}
