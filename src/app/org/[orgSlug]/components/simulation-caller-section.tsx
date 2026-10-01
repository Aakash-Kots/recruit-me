"use client";

import { Play, Stop } from "@phosphor-icons/react";
import { useId } from "react";
import { ScenarioTextField } from "@/app/org/[orgSlug]/components/scenario-text-field";
import { useVoiceSamplePlayer } from "@/hooks/use-voice-sample-player";
import {
  SIMULATION_CALLER_BACKGROUND_MAX_CHARS,
  SIMULATION_CALLER_NAME_MAX_CHARS,
  SIMULATION_CALLER_OPENING_LINE_MAX_CHARS,
  SIMULATION_CALLER_SPEAKING_STYLE_MAX_CHARS,
  SIMULATION_CALLER_WANTS_MAX_CHARS,
  SIMULATION_PERSONA_VOICES,
  SIMULATION_TEMPERAMENT_LABELS,
} from "@/lib/constants/simulations";
import { SegmentedControlSelection } from "@/lib/enums/segmented-control";
import {
  SimulationPersonaTemperament,
  type SimulationPersonaVoice,
} from "@/lib/enums/simulations";
import { cn } from "@/lib/helpers/common/cn";
import type { SimulationPersona } from "@/lib/schemas";
import type {
  SimulationPersonaVoiceOption,
  VoiceSamplePlayer,
} from "@/lib/types/simulations";
import { Label } from "@/shadcn-components/label";
import { SegmentedControl } from "@/shared-components/segmented-control";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationCallerSectionProps = {
  value: SimulationPersona;
  onChange: (next: SimulationPersona) => void;
};

type VoicePickerProps = {
  value: SimulationPersonaVoice;
  onChange: (next: SimulationPersonaVoice) => void;
};

type VoiceOptionProps = {
  option: SimulationPersonaVoiceOption;
  isSelected: boolean;
  player: VoiceSamplePlayer;
  onSelect: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TEMPERAMENT_OPTIONS = Object.values(SimulationPersonaTemperament).map(
  (temperament) => ({
    value: temperament,
    label: SIMULATION_TEMPERAMENT_LABELS[temperament],
  }),
);

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The sample sits beside the pick rather than inside it, so auditioning a voice
// never changes which one is chosen.
function VoiceOption({
  option,
  isSelected,
  player,
  onSelect,
}: VoiceOptionProps) {
  const isPlaying = player.playingUrl === option.sampleUrl;
  const SampleIcon = isPlaying ? Stop : Play;

  return (
    <div
      className={cn(
        "border-border flex items-center gap-2 rounded-lg border p-1 transition-colors",
        isSelected && "border-primary bg-accent",
      )}
    >
      <button
        type="button"
        role="radio"
        aria-checked={isSelected}
        onClick={onSelect}
        className="focus-visible:ring-ring/50 flex min-w-0 flex-1 cursor-pointer flex-col rounded-md px-2 py-1.5 text-left outline-none focus-visible:ring-[3px]"
      >
        <span className="text-sm font-medium">{option.label}</span>
        <span className="text-muted-foreground truncate text-xs">
          {option.description}
        </span>
      </button>
      <button
        type="button"
        aria-label={
          isPlaying
            ? `Stop the ${option.label} sample`
            : `Play the ${option.label} sample`
        }
        onClick={() => player.toggle(option.sampleUrl)}
        className="text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:ring-ring/50 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-[3px]"
      >
        <SampleIcon aria-hidden weight="fill" className="size-4" />
      </button>
    </div>
  );
}

function VoicePicker({ value, onChange }: VoicePickerProps) {
  const player = useVoiceSamplePlayer();
  const labelId = useId();

  return (
    <div className="flex flex-col gap-2">
      <Label id={labelId}>Voice</Label>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        className="grid gap-2 sm:grid-cols-2"
      >
        {SIMULATION_PERSONA_VOICES.map((option) => (
          <VoiceOption
            key={option.voice}
            option={option}
            isSelected={option.voice === value}
            player={player}
            onSelect={() => onChange(option.voice)}
          />
        ))}
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Recruiters describe a customer, never a prompt: these fields are turned into
// the caller's instructions server-side.
/** Who calls: their name, voice, temperament, story and how they talk. */
export function SimulationCallerSection({
  value,
  onChange,
}: SimulationCallerSectionProps) {
  return (
    <div className="flex flex-col gap-5">
      <ScenarioTextField
        label="Name"
        hint="Shown to the candidate as caller ID."
        value={value.name}
        maxLength={SIMULATION_CALLER_NAME_MAX_CHARS}
        placeholder="Dana Ortiz"
        rows={1}
        onChange={(name) => onChange({ ...value, name })}
      />
      <VoicePicker
        value={value.voice}
        onChange={(voice) => onChange({ ...value, voice })}
      />
      <div className="flex flex-col gap-2">
        <Label>Temperament</Label>
        <SegmentedControl
          selection={SegmentedControlSelection.Single}
          ariaLabel="Temperament"
          options={TEMPERAMENT_OPTIONS}
          value={value.temperament}
          onValueChange={(temperament) => onChange({ ...value, temperament })}
        />
      </div>
      <ScenarioTextField
        label="Background"
        hint="Who they are, why they're calling, and what happened before the call."
        value={value.background}
        maxLength={SIMULATION_CALLER_BACKGROUND_MAX_CHARS}
        placeholder="A subscriber for two years who noticed two identical charges this morning…"
        rows={4}
        onChange={(background) => onChange({ ...value, background })}
      />
      <ScenarioTextField
        label="What they want"
        hint={null}
        value={value.wants}
        maxLength={SIMULATION_CALLER_WANTS_MAX_CHARS}
        placeholder="Their money back today, and an acknowledgement this keeps happening"
        rows={2}
        onChange={(wants) => onChange({ ...value, wants })}
      />
      <ScenarioTextField
        label="Speaking style"
        hint={null}
        value={value.speakingStyle}
        maxLength={SIMULATION_CALLER_SPEAKING_STYLE_MAX_CHARS}
        placeholder="Talks fast and cuts in when they hear a script"
        rows={2}
        onChange={(speakingStyle) => onChange({ ...value, speakingStyle })}
      />
      <ScenarioTextField
        label="Opening line"
        hint="Leave it empty and the caller opens in their own words."
        value={value.openingLine}
        maxLength={SIMULATION_CALLER_OPENING_LINE_MAX_CHARS}
        placeholder="Hi, yeah, you've charged me twice this month…"
        rows={2}
        onChange={(openingLine) => onChange({ ...value, openingLine })}
      />
    </div>
  );
}
