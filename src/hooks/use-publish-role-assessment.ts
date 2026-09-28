"use client";

import { setWorkspaceRoleAssessmentStatus } from "@/app/org/[orgSlug]/actions";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import type { RoleAssessmentSummary } from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UsePublishRoleAssessmentInput = {
  organizationId: string;
  roleAssessment: RoleAssessmentSummary;
};

type PublishRoleAssessment = {
  /** The status on screen, already Active while a publish is being confirmed. */
  status: RoleAssessmentStatus;
  publish: () => void;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// An empty brief is refused by the server, which rolls the status back and
// toasts its reason, so there is no readiness check to mirror here.
/** A role assessment's status with an optimistic publish that makes a draft active. */
export function usePublishRoleAssessment({
  organizationId,
  roleAssessment,
}: UsePublishRoleAssessmentInput): PublishRoleAssessment {
  const { state: status, commit } = useOptimisticAction(roleAssessment.status);

  function publish() {
    commit({
      apply: () => RoleAssessmentStatus.Active,
      action: () =>
        setWorkspaceRoleAssessmentStatus({
          organizationId,
          roleAssessmentId: roleAssessment.id,
          status: RoleAssessmentStatus.Active,
        }),
    });
  }

  return { status, publish };
}
