import {
  GithubImportBatchStatus,
  GithubImportItemStatus,
} from "@/lib/enums/imports";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Narrowed by lookup rather than cast, so a pgEnum value this app did not write
// surfaces as null instead of a string masquerading as the TS enum.
/** Read a stored batch status back as the enum, or null if it matches no member. */
export function toGithubImportBatchStatus(
  value: string,
): GithubImportBatchStatus | null {
  return (
    Object.values(GithubImportBatchStatus).find((status) => status === value) ??
    null
  );
}

/** Read a stored item status back as the enum, or null if it matches no member. */
export function toGithubImportItemStatus(
  value: string,
): GithubImportItemStatus | null {
  return (
    Object.values(GithubImportItemStatus).find((status) => status === value) ??
    null
  );
}
