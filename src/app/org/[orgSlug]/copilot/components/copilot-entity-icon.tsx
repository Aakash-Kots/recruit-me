"use client";

import {
  Briefcase,
  ClipboardText,
  FileText,
  type Icon,
  IdentificationCard,
  UserCircle,
} from "@phosphor-icons/react";
import { CopilotEntityKind } from "@/lib/enums/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotEntityIconProps = {
  kind: CopilotEntityKind;
  className?: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ENTITY_ICONS: Record<CopilotEntityKind, Icon> = {
  [CopilotEntityKind.Assessment]: ClipboardText,
  [CopilotEntityKind.Candidate]: UserCircle,
  [CopilotEntityKind.Role]: Briefcase,
  [CopilotEntityKind.RoleCandidate]: IdentificationCard,
  [CopilotEntityKind.RoleAssessment]: FileText,
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The icon a workspace record's kind is shown with, on focus chips and in the @ picker. */
export function CopilotEntityIcon({ kind, className }: CopilotEntityIconProps) {
  const EntityIcon = ENTITY_ICONS[kind];
  return <EntityIcon className={className} />;
}
