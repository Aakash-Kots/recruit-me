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

/** Sub-pages nested under one role, as the last path segment of each. */
export enum RoleView {
  Settings = "settings",
}

/** How a role page orders its candidates. */
export enum RoleLeadSort {
  Added = "added",
  Name = "name",
}

/** Qualifier keys the role filter box understands, matching the search flags. */
export enum RoleLeadFilterKey {
  Lang = "lang",
}

/** Which decision a role page's candidate list is narrowed to. */
export enum RoleCandidatesTab {
  Active = "active",
  Hired = "hired",
  Rejected = "rejected",
  Withdrawn = "withdrawn",
  All = "all",
}

/** Search params that hold a role page's decision tab, filters and sort. */
export enum RoleLeadsSearchParam {
  Status = "status",
  Lang = "lang",
  Query = "q",
  Sort = "sort",
  Brief = "brief",
}
