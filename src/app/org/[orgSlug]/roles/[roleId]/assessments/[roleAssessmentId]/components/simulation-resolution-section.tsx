"use client";

import { ScenarioSection } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/scenario-section";
import {
  ScenarioStringListField,
  ScenarioTextListField,
} from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/scenario-text-list-field";
import {
  SIMULATION_MUST_DO_MAX,
  SIMULATION_MUST_DO_MAX_CHARS,
  SIMULATION_RESOLUTION_MAX_CHARS,
  SIMULATION_RESOLUTIONS_MAX,
} from "@/lib/constants/simulations";
import type { SimulationMustDo, SimulationResolution } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationResolutionSectionProps = {
  resolution: SimulationResolution;
  mustDos: readonly SimulationMustDo[];
  onResolutionChange: (next: SimulationResolution) => void;
  onMustDosChange: (next: SimulationMustDo[]) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The outcomes the call is judged against, and what the candidate must do on it. */
export function SimulationResolutionSection({
  resolution,
  mustDos,
  onResolutionChange,
  onMustDosChange,
}: SimulationResolutionSectionProps) {
  return (
    <ScenarioSection
      title="What good looks like"
      description="Used to evaluate the call. Neither the caller nor the candidate sees this."
    >
      <ScenarioStringListField
        label="Acceptable resolutions"
        hint="Any one of these is a good outcome."
        items={resolution.acceptable}
        maxItems={SIMULATION_RESOLUTIONS_MAX}
        maxLength={SIMULATION_RESOLUTION_MAX_CHARS}
        placeholder="The duplicate charge is refunded and the customer knows when it lands"
        addLabel="Add a resolution"
        onChange={(acceptable) =>
          onResolutionChange({ ...resolution, acceptable })
        }
      />
      <ScenarioStringListField
        label="Unacceptable resolutions"
        hint={null}
        items={resolution.unacceptable}
        maxItems={SIMULATION_RESOLUTIONS_MAX}
        maxLength={SIMULATION_RESOLUTION_MAX_CHARS}
        placeholder="Offering a credit the policies don't allow"
        addLabel="Add a resolution"
        onChange={(unacceptable) =>
          onResolutionChange({ ...resolution, unacceptable })
        }
      />
      <ScenarioTextListField
        label="Must-dos"
        hint="Things the candidate has to do on the call, whatever the outcome."
        items={mustDos}
        getKey={(mustDo) => mustDo.id}
        getText={(mustDo) => mustDo.text}
        withText={(mustDo, text) => ({ ...mustDo, text })}
        createItem={() => ({ id: crypto.randomUUID(), text: "" })}
        maxItems={SIMULATION_MUST_DO_MAX}
        maxLength={SIMULATION_MUST_DO_MAX_CHARS}
        placeholder="Confirm the account holder's identity before discussing billing"
        addLabel="Add a must-do"
        onChange={onMustDosChange}
      />
    </ScenarioSection>
  );
}
