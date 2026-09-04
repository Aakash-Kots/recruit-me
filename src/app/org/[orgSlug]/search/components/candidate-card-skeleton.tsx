import { Card, CardContent } from "@/shadcn-components/card";
import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateCardSkeletonListProps = {
  count: number;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CandidateCardSkeleton() {
  return (
    <Card className="font-sans">
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-5 w-14" />
          </div>
          <Skeleton className="h-4 w-3/4" />
        </div>

        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-5 w-24 rounded-full" />
          <Skeleton className="h-5 w-32 rounded-full" />
          <Skeleton className="h-5 w-20 rounded-full" />
        </div>

        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-4 w-2/5" />
        </div>
      </CardContent>
    </Card>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Three, whatever the shortlist turns out to hold: laying out fifteen outlines
// and returning two people would be fabricating progress, and this is the one
// page that cannot afford to. Hidden from assistive technology because the
// status line already says what is happening.
/** Card-shaped placeholders held while the shortlist is still being built. */
export function CandidateCardSkeletonList({
  count,
}: CandidateCardSkeletonListProps) {
  return (
    <div aria-hidden className="flex flex-col gap-3">
      {Array.from({ length: count }, (_, index) => (
        <CandidateCardSkeleton key={index} />
      ))}
    </div>
  );
}
