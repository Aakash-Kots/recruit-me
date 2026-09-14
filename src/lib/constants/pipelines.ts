import {
  PipelineLeadFilterKey,
  PipelineLeadSort,
  PipelineLeadsView,
  PipelineStageKind,
  PipelineStatus,
} from "@/lib/enums/pipelines";
import { StatusTone } from "@/lib/enums/status";
import type { DefaultPipelineStage } from "@/lib/types/pipelines";
import type { StatePillTone } from "@/lib/types/status";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A recognisable default rather than an empty board: a workspace that has to
// invent its own process before it can shortlist anybody never shortlists.
/** The stages every new pipeline is created with, in order. */
export const DEFAULT_PIPELINE_STAGES: readonly DefaultPipelineStage[] = [
  { name: "Sourced", kind: PipelineStageKind.Sourced },
  { name: "Intro call", kind: PipelineStageKind.Call },
  { name: "Take-home", kind: PipelineStageKind.Assessment },
  { name: "Final call", kind: PipelineStageKind.Call },
  { name: "Offer", kind: PipelineStageKind.Offer },
];

// Spaced rather than contiguous so a stage can be dropped between two others
// without rewriting every row that follows it.
/** The gap left between two adjacent stage positions. */
export const PIPELINE_STAGE_POSITION_STEP = 1000;

/** Longest pipeline name accepted, in characters. */
export const PIPELINE_NAME_MAX_CHARACTERS = 80;

/** Longest pipeline description accepted, in characters. */
export const PIPELINE_DESCRIPTION_MAX_CHARACTERS = 500;

/** Longest stage name accepted, in characters. */
export const PIPELINE_STAGE_NAME_MAX_CHARACTERS = 40;

// A board is read across, so a process nobody could scan is a process nobody
// will keep current.
/** Most stages one pipeline may hold. */
export const PIPELINE_STAGE_MAX_COUNT = 20;

/** Display copy for each stage kind. */
export const PIPELINE_STAGE_KIND_LABELS: Record<PipelineStageKind, string> = {
  [PipelineStageKind.Sourced]: "Sourced",
  [PipelineStageKind.Screening]: "Screening",
  [PipelineStageKind.Call]: "Call",
  [PipelineStageKind.Assessment]: "Assessment",
  [PipelineStageKind.Offer]: "Offer",
  [PipelineStageKind.Custom]: "Custom",
};

/** Display copy for each pipeline status. */
export const PIPELINE_STATUS_LABELS: Record<PipelineStatus, string> = {
  [PipelineStatus.Open]: "Open",
  [PipelineStatus.Closed]: "Closed",
};

/** Colour of each pipeline status; pill-safe, since the pipeline page heads with it. */
export const PIPELINE_STATUS_TONES: Record<PipelineStatus, StatePillTone> = {
  [PipelineStatus.Open]: StatusTone.Green,
  [PipelineStatus.Closed]: StatusTone.Purple,
};

/** Display copy for each way the List view can order leads. */
export const PIPELINE_LEAD_SORT_LABELS: Record<PipelineLeadSort, string> = {
  [PipelineLeadSort.DaysInStage]: "Days in stage",
  [PipelineLeadSort.Name]: "Name A–Z",
  [PipelineLeadSort.StageOrder]: "Stage order",
};

/** Display copy for each pipeline leads view. */
export const PIPELINE_LEADS_VIEW_LABELS: Record<PipelineLeadsView, string> = {
  [PipelineLeadsView.List]: "List",
  [PipelineLeadsView.Board]: "Board",
};

/** Qualifier keys the pipeline filter box parses, in the order they are written back out. */
export const PIPELINE_LEAD_FILTER_KEYS: readonly PipelineLeadFilterKey[] = Object.values(PipelineLeadFilterKey);

// A dropped connection rejects the action instead of returning a failed
// result, so there is no server message to show.
/** Shown when a pipeline page's server action could not be reached at all. */
export const PIPELINE_ACTION_UNREACHABLE_MESSAGE =
  "Could not reach the server. Check your connection and try again.";
