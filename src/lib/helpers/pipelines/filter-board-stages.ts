import { PIPELINE_STAGE_KIND_LABELS } from "@/lib/constants/pipelines";
import { PipelineLeadFilterKey } from "@/lib/enums/pipelines";
import { toFilterToken } from "@/lib/helpers/common/to-filter-token";
import type { BoardStage, FilterBoardStagesInput } from "@/lib/types/pipelines";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Every stage is kept even when none of its leads match, so a filtered board
// still reads left to right as the whole process.
/** A board holding only the leads a parsed filter query matches; values OR within a key, keys AND. */
export function filterBoardStages({
  stages,
  filter,
}: FilterBoardStagesInput): BoardStage[] {
  const stageTokens = (filter.qualifiers[PipelineLeadFilterKey.Stage] ?? []).map(toFilterToken);
  const languageTokens = (filter.qualifiers[PipelineLeadFilterKey.Lang] ?? []).map(toFilterToken);
  const words = filter.text
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length > 0);

  return stages.map((stage) => {
    const isStageMatch =
      stageTokens.length === 0 ||
      stageTokens.includes(toFilterToken(stage.name)) ||
      stageTokens.includes(toFilterToken(PIPELINE_STAGE_KIND_LABELS[stage.kind]));

    return {
      ...stage,
      leads: !isStageMatch
        ? []
        : stage.leads.filter((lead) => {
            const isLanguageMatch =
              languageTokens.length === 0 ||
              lead.languages.some((language) => languageTokens.includes(toFilterToken(language)));
            const searchableText = `${lead.candidate.name} ${lead.candidate.headline ?? ""}`.toLowerCase();
            return isLanguageMatch && words.every((word) => searchableText.includes(word));
          }),
    };
  });
}
