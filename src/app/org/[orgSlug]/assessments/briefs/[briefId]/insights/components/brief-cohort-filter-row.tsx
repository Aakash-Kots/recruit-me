"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BriefInsightsSearchParam } from "@/lib/enums/assessments";
import { buildBriefInsightsSearchParams } from "@/lib/helpers/assessments/build-brief-insights-search-params";
import { readBriefInsightsUrlState } from "@/lib/helpers/assessments/read-brief-insights-url-state";
import type { BriefVersionOption } from "@/lib/types/assessments";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefCohortFilterRowProps = {
  versions: BriefVersionOption[];
  /** The version in view, or null for all versions. */
  version: number | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ALL_VERSIONS_VALUE = "all";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A version change is a real navigation, since every section re-reads for it.
// The segment and sort come from the live URL, which the list rewrites in place.
/** The brief version filter above everything it drives, shown only when there is more than one version. */
export function BriefCohortFilterRow({ versions, version }: BriefCohortFilterRowProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function handleVersionChange(value: string) {
    const nextSearch = buildBriefInsightsSearchParams(
      readBriefInsightsUrlState({
        version: value === ALL_VERSIONS_VALUE ? undefined : value,
        segment: searchParams.get(BriefInsightsSearchParam.Segment) ?? undefined,
        sort: searchParams.get(BriefInsightsSearchParam.Sort) ?? undefined,
      }),
    );
    router.push(nextSearch.length === 0 ? pathname : `${pathname}?${nextSearch}`);
  }

  if (versions.length <= 1) return null;

  return (
    <Select
      value={version === null ? ALL_VERSIONS_VALUE : String(version)}
      onValueChange={handleVersionChange}
    >
      <SelectTrigger
        className="w-48 cursor-pointer"
        size="sm"
        aria-label="Brief version"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL_VERSIONS_VALUE} className="cursor-pointer">
          All versions
        </SelectItem>
        {versions.map((option) => (
          <SelectItem
            key={option.version}
            value={String(option.version)}
            className="cursor-pointer"
          >
            v{option.version} · {option.assessmentCount} sent
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
