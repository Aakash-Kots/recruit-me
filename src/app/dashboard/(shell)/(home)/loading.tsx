import { Card, CardContent, CardHeader, CardTitle } from "@/shadcn-components/card";
import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProfileSectionSkeletonProps = {
  title: string;
  rowCount: number;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ProfileHeaderSkeleton() {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-4 pt-6">
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1.5">
            <Skeleton aria-hidden className="h-5 w-48 rounded-sm motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-4 w-56 rounded-sm motion-reduce:animate-none" />
          </div>
          <Skeleton aria-hidden className="h-4 w-72 max-w-full rounded-sm motion-reduce:animate-none" />
          <div className="flex items-center gap-4">
            <Skeleton aria-hidden className="h-4 w-28 rounded-sm motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-4 w-32 rounded-sm motion-reduce:animate-none" />
          </div>
        </div>
        <Skeleton aria-hidden className="h-8 w-16 rounded-full motion-reduce:animate-none" />
      </CardContent>
    </Card>
  );
}

function ProfileSectionSkeleton({ title, rowCount }: ProfileSectionSkeletonProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-4">
          {Array.from({ length: rowCount }, (_, index) => (
            <li
              key={index}
              className="border-border/60 flex flex-col gap-1.5 border-t pt-4 first:border-t-0 first:pt-0"
            >
              <div className="flex items-center justify-between gap-4">
                <Skeleton aria-hidden className="h-4 w-2/5 rounded-sm motion-reduce:animate-none" />
                <Skeleton aria-hidden className="h-3 w-20 rounded-sm motion-reduce:animate-none" />
              </div>
              <Skeleton aria-hidden className="h-4 w-1/3 rounded-sm motion-reduce:animate-none" />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function ProfileSkillsSkeleton() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Skills</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-2">
          {["w-16", "w-20", "w-14", "w-24", "w-16", "w-12"].map((widthClassName, index) => (
            <Skeleton
              key={index}
              aria-hidden
              className={`h-5 ${widthClassName} rounded-md motion-reduce:animate-none`}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Section titles are static, so they paint for real. The strength checklist is
// left out: it retires once the profile is complete, so it may never appear.
/** Placeholder shaped like the profile's identity card over its masonry of section cards while the profile loads. */
export default function ProfileLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <ProfileHeaderSkeleton />
      <div className="gap-6 lg:columns-2 [&>*]:mb-6 [&>*]:break-inside-avoid">
        <ProfileSectionSkeleton title="Experience" rowCount={3} />
        <ProfileSkillsSkeleton />
        <ProfileSectionSkeleton title="GitHub" rowCount={3} />
        <ProfileSectionSkeleton title="Education" rowCount={2} />
      </div>
    </div>
  );
}
