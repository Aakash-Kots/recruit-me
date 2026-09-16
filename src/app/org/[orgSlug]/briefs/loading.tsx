import { PageHeader } from "@/shared-components/page-header";
import { SkeletonRows } from "@/shared-components/skeleton-rows";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the briefs list box while the briefs load. */
export default function BriefsLoading() {
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Briefs" />
      <SkeletonRows
        rowCount={3}
        hasAvatar={false}
        hasTrailingLabel
        hasHeader
      />
    </div>
  );
}
