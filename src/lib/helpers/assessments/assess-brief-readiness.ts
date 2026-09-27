import {
  ASSESSMENT_BRIEF_READINESS_LABELS,
  ASSESSMENT_BRIEF_UNTITLED_TITLE,
} from "@/lib/constants/assessments";
import { BriefReadinessCheck, BriefSection } from "@/lib/enums/assessments";
import { splitBriefSections } from "@/lib/helpers/assessments/split-brief-sections";
import type {
  AssessBriefReadinessInput,
  BriefReadinessItem,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Advisory only. A body written before the canonical headings existed still
// counts as saying what to build when it has any text before its first heading.
/** Which of the things a good brief says this one already says. */
export function assessBriefReadiness({
  title,
  body,
  roleCount,
}: AssessBriefReadinessInput): BriefReadinessItem[] {
  const blocks = splitBriefSections(body);
  const hasSectionText = (section: BriefSection): boolean =>
    blocks.some((block) => block.section === section && block.text !== "");
  const trimmedTitle = title.trim();

  const isMet: Record<BriefReadinessCheck, boolean> = {
    [BriefReadinessCheck.Title]:
      trimmedTitle !== "" && trimmedTitle !== ASSESSMENT_BRIEF_UNTITLED_TITLE,
    [BriefReadinessCheck.WhatToBuild]:
      hasSectionText(BriefSection.WhatToBuild) || (blocks[0]?.text ?? "") !== "",
    [BriefReadinessCheck.WhatToSubmit]: hasSectionText(BriefSection.WhatToSubmit),
    [BriefReadinessCheck.WhatWeLookAt]: hasSectionText(BriefSection.WhatWeLookAt),
    [BriefReadinessCheck.OnRole]: roleCount > 0,
  };

  return Object.values(BriefReadinessCheck).map((check) => ({
    check,
    label: ASSESSMENT_BRIEF_READINESS_LABELS[check],
    isMet: isMet[check],
  }));
}
