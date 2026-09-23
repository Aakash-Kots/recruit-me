import type {
  PipelineLeadFilterKey,
  PipelineLeadSort,
  PipelineLeadsView,
  PipelineRole,
  PipelineStageKind,
  PipelineStatus,
} from "@/lib/enums/pipelines";
import type { ParsedFilterQuery } from "@/lib/types/filter-query";
import type { BoardLead } from "@/lib/types/leads";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The words in a pipeline name that mark it as one role. */
export type PipelineRoleKeywords = {
  role: PipelineRole;
  keywords: readonly string[];
};

/** One stage of the process every new pipeline starts with. */
export type DefaultPipelineStage = {
  name: string;
  kind: PipelineStageKind;
};

/** One stage as anything that renders a stage picker needs it. */
export type PipelineStageSummary = {
  id: string;
  name: string;
  kind: PipelineStageKind;
  position: number;
};

/** One pipeline as the list page renders it. */
export type PipelineSummary = {
  id: string;
  name: string;
  description: string | null;
  status: PipelineStatus;
  role: PipelineRole;
  stageCount: number;
  /** Active leads only, because closed ones have left the board. */
  activeLeadCount: number;
  createdAt: Date;
};

// The count spans every status, not just active: a stage still holding a
// rejected lead cannot be deleted either, and the editor has to say so.
/** One stage in the editor, with what a delete would have to move. */
export type PipelineSettingsStage = PipelineStageSummary & {
  leadCount: number;
};

/** Everything the settings page edits. */
export type PipelineSettings = {
  pipeline: PipelineSummary;
  stages: PipelineSettingsStage[];
};

/** One board column: a stage and the active leads standing in it. */
export type BoardStage = PipelineStageSummary & {
  leads: BoardLead[];
};

/** The board as one payload, so the page renders from a single read. */
export type PipelineBoard = {
  pipeline: PipelineSummary;
  stages: BoardStage[];
};

/** One pipeline as the search page's shortlist picker lists it. */
export type ShortlistPipelineOption = {
  id: string;
  name: string;
};

// One object rather than three props, because it is drilled from the search
// shell down through the buffer and the card to the control that uses it.
/** Everything the shortlist control needs to put someone into a pipeline. */
export type ShortlistContext = {
  organizationId: string;
  orgSlug: string;
  pipelines: ShortlistPipelineOption[];
};

/** One row of a pipeline's List view: a lead with where its stage sits in the pipeline. */
export type PipelineLeadRow = {
  lead: BoardLead;
  stage: PipelineStageSummary;
  /** 1-based ordinal in the pipeline's stage order, not the gapped DB position. */
  stageIndex: number;
  stageCount: number;
};

/** The view, filter box query and sort a pipeline page holds in its URL. */
export type PipelineLeadsUrlState = {
  view: PipelineLeadsView;
  query: string;
  sort: PipelineLeadSort;
};

/** Raw search param values for a pipeline page, before defaults are applied. */
export type PipelineLeadsRawSearchParams = {
  view: string | undefined;
  stage: string | undefined;
  lang: string | undefined;
  query: string | undefined;
  sort: string | undefined;
};

/** Input to narrow a board's leads to those a parsed filter query matches. */
export type FilterBoardStagesInput = {
  stages: BoardStage[];
  filter: ParsedFilterQuery<PipelineLeadFilterKey>;
};

/** Input to flatten a board into sorted List view rows. */
export type ListPipelineLeadRowsInput = {
  stages: BoardStage[];
  sort: PipelineLeadSort;
};
