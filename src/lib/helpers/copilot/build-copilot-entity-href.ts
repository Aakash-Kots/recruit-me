import { CopilotEntityKind } from "@/lib/enums/copilot";
import {
  buildOrgAssessmentRoute,
  buildOrgCandidateRoute,
  buildOrgRoleAssessmentRoute,
  buildOrgRoleCandidateRoute,
  buildOrgRoleRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { BuildCopilotEntityHrefInput } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

/** The page one linked workspace record opens on. */
export function buildCopilotEntityHref({
  orgSlug,
  target,
}: BuildCopilotEntityHrefInput): string {
  switch (target.kind) {
    case CopilotEntityKind.Assessment:
      return buildOrgAssessmentRoute({ slug: orgSlug, assessmentId: target.id });
    case CopilotEntityKind.Candidate:
      return buildOrgCandidateRoute({
        slug: orgSlug,
        candidateProfileId: target.id,
      });
    case CopilotEntityKind.Role:
      return buildOrgRoleRoute({ slug: orgSlug, roleId: target.id });
    case CopilotEntityKind.RoleCandidate:
      return buildOrgRoleCandidateRoute({
        slug: orgSlug,
        roleCandidateId: target.id,
      });
    case CopilotEntityKind.RoleAssessment:
      return buildOrgRoleAssessmentRoute({
        slug: orgSlug,
        roleId: target.roleId,
        roleAssessmentId: target.id,
      });
  }
}
