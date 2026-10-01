"use client";

import { Plus, Trash } from "@phosphor-icons/react";
import { ScenarioSection } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/scenario-section";
import {
  SIMULATION_HIDDEN_FACT_MAX_CHARS,
  SIMULATION_HIDDEN_FACT_REVEAL_MAX_CHARS,
  SIMULATION_HIDDEN_FACTS_MAX,
} from "@/lib/constants/simulations";
import type { SimulationHiddenFact } from "@/lib/schemas";
import { Button } from "@/shadcn-components/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from "@/shadcn-components/input-group";
import { RowIconButton } from "@/shared-components/row-icon-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationHiddenFactsSectionProps = {
  hiddenFacts: readonly SimulationHiddenFact[];
  onChange: (next: SimulationHiddenFact[]) => void;
};

type HiddenFactRowProps = {
  hiddenFact: SimulationHiddenFact;
  position: number;
  onChange: (next: SimulationHiddenFact) => void;
  onRemove: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** One numbered fact and the condition under which the caller gives it up. */
function HiddenFactRow({
  hiddenFact,
  position,
  onChange,
  onRemove,
}: HiddenFactRowProps) {
  return (
    <li className="border-border flex gap-3 rounded-lg border p-3">
      <span className="text-muted-foreground pt-2 font-mono text-xs tabular-nums">
        {position}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <InputGroup>
          <InputGroupTextarea
            aria-label={`Hidden fact ${position}`}
            rows={2}
            maxLength={SIMULATION_HIDDEN_FACT_MAX_CHARS}
            placeholder="They were charged twice last month too, and never noticed"
            value={hiddenFact.fact}
            onChange={(event) =>
              onChange({ ...hiddenFact, fact: event.target.value })
            }
          />
          <InputGroupAddon align="block-end">
            <InputGroupText className="ml-auto font-mono text-xs tabular-nums">
              {hiddenFact.fact.length}/{SIMULATION_HIDDEN_FACT_MAX_CHARS}
            </InputGroupText>
          </InputGroupAddon>
        </InputGroup>
        <InputGroup>
          <InputGroupAddon align="inline-start">
            <InputGroupText>Says it when</InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            aria-label={`When the caller reveals hidden fact ${position}`}
            maxLength={SIMULATION_HIDDEN_FACT_REVEAL_MAX_CHARS}
            placeholder="asked to check earlier statements"
            value={hiddenFact.revealWhen}
            onChange={(event) =>
              onChange({ ...hiddenFact, revealWhen: event.target.value })
            }
          />
        </InputGroup>
      </div>
      <RowIconButton
        label={`Remove hidden fact ${position}`}
        icon={Trash}
        isDisabled={false}
        onClick={onRemove}
      />
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A fact only comes out when the candidate asks the right way, which is how the
// call tells probing apart from reading the script.
/** What the caller knows but only says when asked, each with the condition that draws it out. */
export function SimulationHiddenFactsSection({
  hiddenFacts,
  onChange,
}: SimulationHiddenFactsSectionProps) {
  const isAtCap = hiddenFacts.length >= SIMULATION_HIDDEN_FACTS_MAX;

  return (
    <ScenarioSection
      title="What they know"
      description="Facts the caller holds back until the candidate asks the right question. The candidate never sees these."
    >
      {hiddenFacts.length === 0 ? null : (
        <ol className="flex flex-col gap-2">
          {hiddenFacts.map((hiddenFact, index) => (
            <HiddenFactRow
              key={hiddenFact.id}
              hiddenFact={hiddenFact}
              position={index + 1}
              onChange={(next) =>
                onChange(
                  hiddenFacts.map((entry) =>
                    entry.id === next.id ? next : entry,
                  ),
                )
              }
              onRemove={() =>
                onChange(
                  hiddenFacts.filter((entry) => entry.id !== hiddenFact.id),
                )
              }
            />
          ))}
        </ol>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isAtCap}
        className="cursor-pointer self-start"
        onClick={() =>
          onChange([
            ...hiddenFacts,
            { id: crypto.randomUUID(), fact: "", revealWhen: "" },
          ])
        }
      >
        <Plus aria-hidden />
        {isAtCap
          ? `${SIMULATION_HIDDEN_FACTS_MAX} facts at most`
          : "Add a hidden fact"}
      </Button>
    </ScenarioSection>
  );
}
