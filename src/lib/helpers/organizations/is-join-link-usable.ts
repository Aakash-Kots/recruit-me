// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IsJoinLinkUsableInput = {
  revokedAt: Date | null;
  expiresAt: Date | null;
  now: Date;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Whether a join link may still admit someone at this moment. */
export function isJoinLinkUsable({
  revokedAt,
  expiresAt,
  now,
}: IsJoinLinkUsableInput): boolean {
  if (revokedAt !== null) return false;
  return expiresAt === null || expiresAt.getTime() > now.getTime();
}
