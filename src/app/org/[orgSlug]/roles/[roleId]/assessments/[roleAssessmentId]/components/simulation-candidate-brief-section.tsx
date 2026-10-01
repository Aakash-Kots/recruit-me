"use client";

import { MarkdownField } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/markdown-field";
import { ScenarioSection } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/scenario-section";
import { ScenarioStringListField } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/scenario-text-list-field";
import { ScenarioTextField } from "@/app/org/[orgSlug]/components/scenario-text-field";
import {
  SIMULATION_BRIEF_POLICIES_MAX_CHARS,
  SIMULATION_BRIEF_ROLE_MAX_CHARS,
  SIMULATION_BRIEF_SITUATION_MAX_CHARS,
  SIMULATION_OFFER_MAX_CHARS,
  SIMULATION_OFFERS_MAX,
  SIMULATION_TITLE_MAX_CHARS,
} from "@/lib/constants/simulations";
import type { SimulationCandidateBrief } from "@/lib/schemas";
import { Label } from "@/shadcn-components/label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationCandidateBriefSectionProps = {
  title: string;
  brief: SimulationCandidateBrief;
  onTitleChange: (title: string) => void;
  onBriefChange: (brief: SimulationCandidateBrief) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The case notes a candidate reads before and during the call: who they are, the ticket, the policies and the offers. */
export function SimulationCandidateBriefSection({
  title,
  brief,
  onTitleChange,
  onBriefChange,
}: SimulationCandidateBriefSectionProps) {
  return (
    <ScenarioSection
      title="Candidate brief"
      description="The case notes the candidate reads before the call and keeps open during it."
    >
      <ScenarioTextField
        label="Call title"
        hint={null}
        value={title}
        maxLength={SIMULATION_TITLE_MAX_CHARS}
        placeholder="A customer charged twice for one subscription"
        rows={1}
        onChange={onTitleChange}
      />
      <ScenarioTextField
        label="Who you are"
        hint="The candidate's role on the call, in a sentence or two."
        value={brief.role}
        maxLength={SIMULATION_BRIEF_ROLE_MAX_CHARS}
        placeholder="You're a support specialist at Brightline, a streaming service…"
        rows={2}
        onChange={(role) => onBriefChange({ ...brief, role })}
      />
      <ScenarioTextField
        label="What the ticket shows"
        hint="What the candidate can see about the customer before they pick up."
        value={brief.situation}
        maxLength={SIMULATION_BRIEF_SITUATION_MAX_CHARS}
        placeholder="Two charges of $14.99 on the 3rd, one subscription on the account…"
        rows={4}
        onChange={(situation) => onBriefChange({ ...brief, situation })}
      />
      <div className="flex flex-col gap-2">
        <Label>Policies</Label>
        <MarkdownField
          value={brief.policies}
          onChange={(policies) => onBriefChange({ ...brief, policies })}
          ariaLabel="Policies"
          placeholder="The rules the candidate works within: refunds, credits, escalation…"
          maxLength={SIMULATION_BRIEF_POLICIES_MAX_CHARS}
        />
      </div>
      <ScenarioStringListField
        label="Can offer"
        hint={null}
        items={brief.canOffer}
        maxItems={SIMULATION_OFFERS_MAX}
        maxLength={SIMULATION_OFFER_MAX_CHARS}
        placeholder="A refund of the duplicate charge"
        addLabel="Add an offer"
        onChange={(canOffer) => onBriefChange({ ...brief, canOffer })}
      />
      <ScenarioStringListField
        label="Can't offer"
        hint={null}
        items={brief.cannotOffer}
        maxItems={SIMULATION_OFFERS_MAX}
        maxLength={SIMULATION_OFFER_MAX_CHARS}
        placeholder="A free month"
        addLabel="Add a limit"
        onChange={(cannotOffer) => onBriefChange({ ...brief, cannotOffer })}
      />
    </ScenarioSection>
  );
}
