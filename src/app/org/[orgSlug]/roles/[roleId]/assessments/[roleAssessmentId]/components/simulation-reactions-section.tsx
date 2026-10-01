"use client";

import { ScenarioSection } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/scenario-section";
import { ScenarioTextField } from "@/app/org/[orgSlug]/components/scenario-text-field";
import {
  SIMULATION_HANGS_UP_MAX_CHARS,
  SIMULATION_REACTION_MAX_CHARS,
} from "@/lib/constants/simulations";
import type { SimulationPersona } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationReactionsSectionProps = {
  persona: SimulationPersona;
  onChange: (next: SimulationPersona) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** What calms the caller, what makes them angrier, and what makes them hang up. */
export function SimulationReactionsSection({
  persona,
  onChange,
}: SimulationReactionsSectionProps) {
  return (
    <ScenarioSection
      title="How they react"
      description="How the caller responds to what the candidate says. The candidate never sees this."
    >
      <ScenarioTextField
        label="Calms down when"
        hint={null}
        value={persona.calmsWhen}
        maxLength={SIMULATION_REACTION_MAX_CHARS}
        placeholder="The candidate acknowledges the double charge and says what happens next"
        rows={2}
        onChange={(calmsWhen) => onChange({ ...persona, calmsWhen })}
      />
      <ScenarioTextField
        label="Escalates when"
        hint={null}
        value={persona.escalatesWhen}
        maxLength={SIMULATION_REACTION_MAX_CHARS}
        placeholder="They hear a script, or get asked for details they already gave"
        rows={2}
        onChange={(escalatesWhen) => onChange({ ...persona, escalatesWhen })}
      />
      <ScenarioTextField
        label="Hangs up when"
        hint="Leave it empty and the caller stays on the line until the candidate ends the call."
        value={persona.hangsUpWhen}
        maxLength={SIMULATION_HANGS_UP_MAX_CHARS}
        placeholder="They're put on hold twice, or told nothing can be done"
        rows={2}
        onChange={(hangsUpWhen) => onChange({ ...persona, hangsUpWhen })}
      />
    </ScenarioSection>
  );
}
