"use client";

import { RoleCandidateDecisionMenu } from "@/app/org/[orgSlug]/components/role-candidate-decision-menu";
import {
  ROLE_CANDIDATE_STATUS_LABELS,
  ROLE_CANDIDATE_STATUS_TONES,
} from "@/lib/constants/role-candidates";
import {
  RoleCandidateDecisionMenuTriggerKind,
  type RoleCandidateStatus,
} from "@/lib/enums/role-candidates";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateDecisionProps = {
  status: RoleCandidateStatus;
  onSetStatus: (status: RoleCandidateStatus) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A role candidate's decision as a label, with a menu to change it. */
export function CandidateDecision({
  status,
  onSetStatus,
}: CandidateDecisionProps) {
  return (
    <div className="flex shrink-0 items-center gap-2 sm:ml-auto">
      <StatusLabel
        tone={ROLE_CANDIDATE_STATUS_TONES[status]}
        label={ROLE_CANDIDATE_STATUS_LABELS[status]}
      />
      <RoleCandidateDecisionMenu
        trigger={{ kind: RoleCandidateDecisionMenuTriggerKind.Icon }}
        status={status}
        onSetStatus={onSetStatus}
      />
    </div>
  );
}
