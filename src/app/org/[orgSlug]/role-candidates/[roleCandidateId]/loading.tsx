import { Card, CardContent } from "@/shadcn-components/card";
import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SideCardSkeletonProps = {
  title: string;
  lineCount: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PROFILE_SECTION_COUNT = 3;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function RoleCandidateHeaderSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <Skeleton aria-hidden className="h-4 w-32 rounded-sm motion-reduce:animate-none" />
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-4">
          <Skeleton aria-hidden className="h-8 w-64 rounded-sm motion-reduce:animate-none" />
          <Skeleton aria-hidden className="size-9 rounded-full motion-reduce:animate-none" />
        </div>
        <Skeleton aria-hidden className="h-4 w-80 max-w-full rounded-sm motion-reduce:animate-none" />
      </div>
    </div>
  );
}

function ProfilePanelSkeleton() {
  return (
    <Card>
      <CardContent className="flex flex-col gap-6">
        <Skeleton aria-hidden className="h-4 w-3/5 rounded-sm motion-reduce:animate-none" />
        {Array.from({ length: PROFILE_SECTION_COUNT }, (_, index) => (
          <div key={index} className="flex flex-col gap-3">
            <Skeleton aria-hidden className="h-3.5 w-32 rounded-sm motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-3 w-full rounded-sm motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-3 w-4/5 rounded-sm motion-reduce:animate-none" />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function SideCardSkeleton({ title, lineCount }: SideCardSkeletonProps) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">{title}</h2>
        {Array.from({ length: lineCount }, (_, index) => (
          <Skeleton key={index} aria-hidden className="h-10 w-full rounded-md motion-reduce:animate-none" />
        ))}
      </CardContent>
    </Card>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the role candidate's header, profile column and the assessments, timeline and notes cards. */
export default function RoleCandidateLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <RoleCandidateHeaderSkeleton />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <ProfilePanelSkeleton />
        <div className="flex flex-col gap-6">
          <SideCardSkeleton title="Assessments" lineCount={2} />
          <SideCardSkeleton title="Timeline" lineCount={3} />
          <SideCardSkeleton title="Notes" lineCount={1} />
        </div>
      </div>
    </div>
  );
}
