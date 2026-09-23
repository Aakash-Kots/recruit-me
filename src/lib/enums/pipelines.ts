// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `pipeline_status` pgEnum in schema.ts.
/** Whether a pipeline still accepts new leads. */
export enum PipelineStatus {
  Open = "open",
  Closed = "closed",
}

// Mirrors the `pipeline_role` pgEnum in schema.ts.
/** The kind of role a pipeline hires for, which picks the avatar it shows. */
export enum PipelineRole {
  Engineering = "engineering",
  Design = "design",
  Product = "product",
  Data = "data",
  Sales = "sales",
  Marketing = "marketing",
  Operations = "operations",
  People = "people",
  General = "general",
}

// Mirrors the `pipeline_stage_kind` pgEnum in schema.ts. The kind is what later
// features attach to — a call stage is where a scheduled call belongs — so a
// renamed stage keeps meaning something to the rest of the product.
/** What kind of step one stage of a pipeline is. */
export enum PipelineStageKind {
  Sourced = "sourced",
  Screening = "screening",
  Call = "call",
  Assessment = "assessment",
  Offer = "offer",
  Custom = "custom",
}

/** Sub-pages nested under one pipeline, as the last path segment of each. */
export enum PipelineView {
  Closed = "closed",
  Settings = "settings",
}

/** The two ways one pipeline's active leads are laid out on its page. */
export enum PipelineLeadsView {
  List = "list",
  Board = "board",
}

/** How the List view orders a pipeline's active leads. */
export enum PipelineLeadSort {
  DaysInStage = "days",
  Name = "name",
  StageOrder = "stage",
}

/** Qualifier keys the pipeline filter box understands, matching the search flags. */
export enum PipelineLeadFilterKey {
  Stage = "stage",
  Lang = "lang",
}

/** Search params that hold a pipeline page's view, filters and sort. */
export enum PipelineLeadsSearchParam {
  View = "view",
  Stage = "stage",
  Lang = "lang",
  Query = "q",
  Sort = "sort",
}
