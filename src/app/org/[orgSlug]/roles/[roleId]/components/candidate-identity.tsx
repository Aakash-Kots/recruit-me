import Link from "next/link";
import { AvatarSize } from "@/lib/enums/avatar";
import { buildOrgRoleCandidateRoute } from "@/lib/helpers/routes/build-org-route";
import type { RoleGridCandidate } from "@/lib/types/roles";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateIdentityProps = {
  orgSlug: string;
  entry: RoleGridCandidate;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A role candidate's avatar, name linking to their person page, and headline. */
export function CandidateIdentity({ orgSlug, entry }: CandidateIdentityProps) {
  const { candidate } = entry;

  return (
    <div className="flex min-w-0 items-center gap-3 sm:max-w-64">
      <UserAvatar
        name={candidate.name}
        image={candidate.image}
        size={AvatarSize.Md}
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        <Link
          href={buildOrgRoleCandidateRoute({
            slug: orgSlug,
            roleCandidateId: entry.roleCandidateId,
          })}
          className="hover:text-primary focus-visible:ring-ring/50 cursor-pointer truncate rounded-sm text-sm font-semibold outline-none focus-visible:ring-[3px]"
        >
          {candidate.name}
        </Link>
        {candidate.headline === null ? null : (
          <span className="text-muted-foreground truncate text-xs">
            {candidate.headline}
          </span>
        )}
      </div>
    </div>
  );
}
