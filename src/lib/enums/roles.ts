// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `role_status` pgEnum in schema.ts.
/** Whether a role still accepts new role candidates. */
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
  CustomerSupport = "customer_support",
  People = "people",
  General = "general",
}

/** Sub-pages nested under one role, as the last path segment of each. */
export enum RoleView {
  Settings = "settings",
}

/** Qualifier keys the role filter box understands, matching the search flags. */
export enum RoleCandidateFilterKey {
  Lang = "lang",
}

/** Search params that hold a role page's filters and selected assessment. */
export enum RoleCandidatesSearchParam {
  Lang = "lang",
  Query = "q",
  Assessment = "assessment",
}
