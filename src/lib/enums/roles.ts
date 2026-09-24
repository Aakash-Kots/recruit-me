// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `role_status` pgEnum in schema.ts.
/** Whether a role still accepts new leads. */
export enum RoleStatus {
  Open = "open",
  Closed = "closed",
}

// Mirrors the `role_category` pgEnum in schema.ts.
/** The kind of work a role hires for, which picks the avatar it shows. */
export enum RoleCategory {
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

// Mirrors the `role_stage_kind` pgEnum in schema.ts. The kind is what later
// features attach to — a call stage is where a scheduled call belongs — so a
// renamed stage keeps meaning something to the rest of the product.
/** What kind of step one stage of a role is. */
export enum RoleStageKind {
  Sourced = "sourced",
  Screening = "screening",
  Call = "call",
  Assessment = "assessment",
  Offer = "offer",
  Custom = "custom",
}

/** Sub-pages nested under one role, as the last path segment of each. */
export enum RoleView {
  Closed = "closed",
  Settings = "settings",
}

/** The two ways one role's active leads are laid out on its page. */
export enum RoleLeadsView {
  List = "list",
  Board = "board",
}

/** How the List view orders a role's active leads. */
export enum RoleLeadSort {
  DaysInStage = "days",
  Name = "name",
  StageOrder = "stage",
}

/** Qualifier keys the role filter box understands, matching the search flags. */
export enum RoleLeadFilterKey {
  Stage = "stage",
  Lang = "lang",
}

/** Search params that hold a role page's view, filters and sort. */
export enum RoleLeadsSearchParam {
  View = "view",
  Stage = "stage",
  Lang = "lang",
  Query = "q",
  Sort = "sort",
}
