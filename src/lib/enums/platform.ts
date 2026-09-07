// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

// Mirrors the `platform_role` pgEnum in schema.ts. Platform-wide and unrelated
// to OrganizationRole, which only says what someone may do inside one workspace.
/** What a user may do across the platform, independent of any workspace. */
export enum PlatformRole {
  Member = "member",
  Admin = "admin",
}
