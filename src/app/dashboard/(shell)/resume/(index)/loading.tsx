import { RESUME_PAGE_META } from "@/lib/constants/resume";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { Card, CardContent } from "@/shadcn-components/card";
import { Skeleton } from "@/shadcn-components/skeleton";
import { ListBox, ListBoxHeader, ListBoxRow, ListBoxRows } from "@/shared-components/list-box";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RESUME_DETAIL_ROW_COUNT = 2;
const CLAIM_ROW_COUNT = 3;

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

function ResumeCardSkeleton() {
  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
        <div className="flex items-center gap-2">
          <Skeleton aria-hidden className="h-4 w-44 rounded-sm motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-5 w-16 rounded-full motion-reduce:animate-none" />
        </div>
        <Skeleton aria-hidden className="h-8 w-36 rounded-md motion-reduce:animate-none" />
      </ListBoxHeader>
      <ListBoxRows>
        {Array.from({ length: RESUME_DETAIL_ROW_COUNT }, (_, index) => (
          <ListBoxRow key={index}>
            <div className="w-28 shrink-0">
              <Skeleton aria-hidden className="h-4 w-16 rounded-sm motion-reduce:animate-none" />
            </div>
            <Skeleton aria-hidden className="h-4 w-48 rounded-sm motion-reduce:animate-none" />
          </ListBoxRow>
        ))}
      </ListBoxRows>
    </ListBox>
  );
}

function ClaimVerdictsSkeleton() {
  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Title} title="Claim verification" />
      <div className="border-border flex flex-col gap-1.5 border-b px-4 py-3">
        <Skeleton aria-hidden className="h-4 w-full rounded-sm motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-4 w-2/3 rounded-sm motion-reduce:animate-none" />
      </div>
      <ListBoxRows>
        {Array.from({ length: CLAIM_ROW_COUNT }, (_, index) => (
          <ListBoxRow key={index}>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex items-center gap-2">
                <Skeleton aria-hidden className="h-5 w-24 rounded-full motion-reduce:animate-none" />
                <Skeleton aria-hidden className="h-3 w-48 rounded-sm motion-reduce:animate-none" />
              </div>
              <Skeleton aria-hidden className="h-4 w-3/5 rounded-sm motion-reduce:animate-none" />
              <Skeleton aria-hidden className="h-4 w-4/5 rounded-sm motion-reduce:animate-none" />
              <Skeleton aria-hidden className="h-3 w-40 rounded-sm motion-reduce:animate-none" />
            </div>
          </ListBoxRow>
        ))}
      </ListBoxRows>
    </ListBox>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The header and the verification box's title are static, so they paint for
// real and only the resume and its verdicts wait.
/** Placeholder shaped like the Resume header, the details card, the current document's box, and the claim verification list while they load. */
export default function ResumeLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <PageHeader
        title="Resume"
        meta={RESUME_PAGE_META}
      />
      <ProfileHeaderSkeleton />
      <ResumeCardSkeleton />
      <ClaimVerdictsSkeleton />
    </div>
  );
}
