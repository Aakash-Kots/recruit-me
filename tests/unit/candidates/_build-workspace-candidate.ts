import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import type {
  WorkspaceCandidate,
  WorkspaceCandidateRole,
} from "@/lib/types/candidates";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildRoleCandidateInput = {
  roleCandidateId: string;
  roleName: string;
  status?: RoleCandidateStatus;
};

type BuildWorkspaceCandidateInput = {
  id: string;
  name: string;
  headline?: string | null;
  location?: string | null;
  roleCandidates: WorkspaceCandidateRole[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A tracked candidate's role candidate with test defaults. */
export function buildRoleCandidate({
  roleCandidateId,
  roleName,
  status = RoleCandidateStatus.Active,
}: BuildRoleCandidateInput): WorkspaceCandidateRole {
  return {
    roleCandidateId,
    roleId: `pl-${roleName}`,
    roleName,
    status,
    latestAssessmentStatus: null,
    updatedAt: new Date("2026-09-01T00:00:00Z"),
  };
}

/** A tracked candidate with test defaults. */
export function buildWorkspaceCandidate({
  id,
  name,
  headline = null,
  location = null,
  roleCandidates,
}: BuildWorkspaceCandidateInput): WorkspaceCandidate {
  return {
    candidate: {
      candidateProfileId: id,
      userId: `user-${id}`,
      name,
      image: null,
      headline,
      location,
      yearsExperience: null,
      isSearchable: true,
    },
    roleCandidates,
    latestAssessment: null,
  };
}
