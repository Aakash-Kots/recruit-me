import { SkeletonRows } from "@/shared-components/skeleton-rows";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the issued or briefs list box, under the section's header, while the list loads. */
export default function AssessmentsIndexLoading() {
  return (
    <SkeletonRows
      rowCount={3}
      hasAvatar={false}
      hasTrailingLabel
      hasHeader
    />
  );
}
