import {
  COMPANY_DOCUMENT_FAILED_STAGES,
  COMPANY_DOCUMENT_READ_STAGES,
  COMPANY_DOCUMENT_SETTLED_STAGES,
} from "@/lib/constants/company-context";
import {
  CompanyContextSceneBeat,
  CompanyDocumentStage,
} from "@/lib/enums/company-context";
import { resolveCompanyDocumentItemTitle } from "@/lib/helpers/company-context/resolve-company-document-item-title";
import type {
  CompanyContextSceneProgress,
  CompanyDocumentItem,
} from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SummarizeCompanyContextSceneInput = {
  /** The scene batch's rows. */
  items: readonly CompanyDocumentItem[];
  /** Advances on a timer; wraps within whichever rows the current beat is about. */
  focusIndex: number;
};

type BuildStatusLabelInput = {
  beat: CompanyContextSceneBeat;
  beatItems: readonly CompanyDocumentItem[];
  focusItem: CompanyDocumentItem | null;
  totalCount: number;
  readyCount: number;
  failedCount: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function resolveBeat(items: readonly CompanyDocumentItem[]): CompanyContextSceneBeat {
  const hasStage = (stage: CompanyDocumentStage) =>
    items.some((item) => item.stage === stage);
  if (hasStage(CompanyDocumentStage.Uploading)) return CompanyContextSceneBeat.Uploading;
  if (hasStage(CompanyDocumentStage.Reading)) return CompanyContextSceneBeat.Reading;
  if (hasStage(CompanyDocumentStage.Queued)) return CompanyContextSceneBeat.Queued;
  return CompanyContextSceneBeat.Done;
}

function buildDoneLabel({
  totalCount,
  readyCount,
  failedCount,
}: Omit<BuildStatusLabelInput, "beat" | "beatItems" | "focusItem">): string {
  if (failedCount === 0) {
    return totalCount === 1
      ? "Your document is ready"
      : `All ${totalCount} documents are ready`;
  }
  if (readyCount === 0) {
    return totalCount === 1
      ? "That file couldn't be added"
      : `None of the ${totalCount} files could be added`;
  }
  return `${readyCount} ready · ${failedCount} couldn't be added`;
}

// Only stages the pipeline really has are named: nothing downstream reads facts yet.
function buildStatusLabel(input: BuildStatusLabelInput): string {
  const { beat, beatItems, focusItem } = input;
  const focusTitle = focusItem === null ? "" : resolveCompanyDocumentItemTitle(focusItem);

  switch (beat) {
    case CompanyContextSceneBeat.Uploading:
      return beatItems.length === 1
        ? `Uploading ${focusTitle}`
        : `Uploading ${beatItems.length} files`;
    case CompanyContextSceneBeat.Reading:
      return `Reading ${focusTitle}…`;
    case CompanyContextSceneBeat.Queued:
      return beatItems.length === 1
        ? `Getting ready to read ${focusTitle}`
        : `Getting ready to read ${beatItems.length} documents`;
    case CompanyContextSceneBeat.Done:
      return buildDoneLabel(input);
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The processing scene's tallies, the beat it narrates, its status copy and the row on top. */
export function summarizeCompanyContextScene({
  items,
  focusIndex,
}: SummarizeCompanyContextSceneInput): CompanyContextSceneProgress {
  const beat = resolveBeat(items);
  const beatStage: Record<CompanyContextSceneBeat, CompanyDocumentStage | null> = {
    [CompanyContextSceneBeat.Uploading]: CompanyDocumentStage.Uploading,
    [CompanyContextSceneBeat.Reading]: CompanyDocumentStage.Reading,
    [CompanyContextSceneBeat.Queued]: CompanyDocumentStage.Queued,
    [CompanyContextSceneBeat.Done]: null,
  };
  const beatItems = items.filter((item) => item.stage === beatStage[beat]);
  const focusItem =
    beatItems.length === 0 ? null : (beatItems[focusIndex % beatItems.length] ?? null);

  const totalCount = items.length;
  const readyCount = items.filter((item) =>
    COMPANY_DOCUMENT_READ_STAGES.includes(item.stage),
  ).length;
  const failedCount = items.filter((item) =>
    COMPANY_DOCUMENT_FAILED_STAGES.includes(item.stage),
  ).length;
  const settledCount = items.filter((item) =>
    COMPANY_DOCUMENT_SETTLED_STAGES.includes(item.stage),
  ).length;

  return {
    totalCount,
    readyCount,
    failedCount,
    settledCount,
    beat,
    statusLabel: buildStatusLabel({
      beat,
      beatItems,
      focusItem,
      totalCount,
      readyCount,
      failedCount,
    }),
    focusItem,
  };
}
