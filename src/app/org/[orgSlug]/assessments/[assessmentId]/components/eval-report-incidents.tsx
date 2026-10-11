"use client";

import { IncidentMomentButton } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/incident-moment-button";
import { useEvalReportUrlState } from "@/hooks/use-eval-report-url-state";
import { STEERING_DIMENSIONS } from "@/lib/constants/assessment-evals";
import {
  EVAL_INCIDENT_FILTER_EMPTY_NOTES,
  EVAL_INCIDENT_FILTER_LABELS,
  EVAL_INCIDENT_KIND_DESCRIPTIONS,
  EVAL_INCIDENT_KIND_LABELS,
  INCIDENT_OUTCOME_LABELS,
  INCIDENT_OUTCOME_TONES,
} from "@/lib/constants/eval-incidents";
import {
  EvalIncidentFilter,
  IncidentOutcome,
} from "@/lib/enums/eval-incidents";
import { TourTarget } from "@/lib/enums/onboarding";
import { cn } from "@/lib/helpers/common/cn";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import {
  countIncidentsByFilter,
  describeIncidentRecording,
  filterIncidents,
  toIncidentEvidenceId,
} from "@/lib/helpers/eval-incidents/steering-report";
import type {
  EvalIncidentView,
  IncidentDimensionOutcome,
} from "@/lib/types/eval-incidents";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReportIncidentsProps = {
  /** In key order, which is time order. */
  incidents: EvalIncidentView[];
  /** The incident the evidence pane shows when nothing is selected. */
  defaultEvidenceId: string | null;
  displayTimeZone: string;
};

type IncidentFilterChipsProps = {
  counts: Record<EvalIncidentFilter, number>;
  activeFilter: EvalIncidentFilter;
  onSelect: (filter: EvalIncidentFilter) => void;
};

type IncidentCardProps = {
  incident: EvalIncidentView;
  isActive: boolean;
  onSelect: () => void;
  displayTimeZone: string;
  /** Whether this card's first Watch button is the one a guided tour spotlights. */
  isTourCard: boolean;
};

type IncidentOutcomePillsProps = {
  outcomes: IncidentDimensionOutcome[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function IncidentFilterChips({
  counts,
  activeFilter,
  onSelect,
}: IncidentFilterChipsProps) {
  return (
    <div
      role="group"
      aria-label="Filter incidents by outcome"
      className="flex flex-wrap gap-1.5"
    >
      {Object.values(EvalIncidentFilter).map((filter) => (
        <button
          key={filter}
          type="button"
          aria-pressed={filter === activeFilter}
          onClick={() => onSelect(filter)}
          className={cn(
            "focus-visible:ring-ring/50 inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors outline-none focus-visible:ring-[3px]",
            filter === activeFilter
              ? "border-primary bg-primary/10 text-foreground"
              : "text-muted-foreground hover:text-foreground hover:border-foreground/20",
          )}
        >
          {EVAL_INCIDENT_FILTER_LABELS[filter]}
          <span className="tabular-nums">{counts[filter]}</span>
        </button>
      ))}
    </div>
  );
}

// An excluded dimension never counted toward the rate, so it gets no pill.
function IncidentOutcomePills({ outcomes }: IncidentOutcomePillsProps) {
  const scored = outcomes.filter(
    ({ outcome }) => outcome !== IncidentOutcome.Excluded,
  );
  if (scored.length === 0) return null;

  return (
    <ul aria-label="Outcome per dimension" className="flex flex-wrap gap-1.5">
      {scored.map(({ dimension, outcome }) => (
        <li key={dimension}>
          <StatusLabel
            tone={INCIDENT_OUTCOME_TONES[outcome]}
            label={`${STEERING_DIMENSIONS.find(({ key }) => key === dimension)?.label ?? dimension}: ${INCIDENT_OUTCOME_LABELS[outcome]}`}
          />
        </li>
      ))}
    </ul>
  );
}

// The select button stretches over the whole card, and the Watch buttons sit
// above it, so the card selects without nesting buttons.
function IncidentCard({
  incident,
  isActive,
  onSelect,
  displayTimeZone,
  isTourCard,
}: IncidentCardProps) {
  const kind = incident.evidence.kind;
  const recording = describeIncidentRecording(incident);

  return (
    <article
      className={cn(
        "relative flex flex-col gap-3 rounded-xl border p-4 transition-colors",
        isActive ? "border-primary bg-primary/5" : "hover:border-foreground/20",
      )}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <button
          type="button"
          aria-pressed={isActive}
          onClick={onSelect}
          className="focus-visible:ring-ring/50 cursor-pointer rounded-sm text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:ring-[3px]"
        >
          <span className="text-muted-foreground font-mono text-xs">
            {incident.key}
          </span>{" "}
          {EVAL_INCIDENT_KIND_LABELS[kind]}
        </button>
        <span className="text-muted-foreground text-xs">
          {formatDateTime({
            value: incident.startedAt,
            timeZone: displayTimeZone,
          })}
        </span>
        {incident.isNearDeadline ? (
          <span className="text-status-amber text-xs font-medium">
            Near the deadline
          </span>
        ) : null}
      </div>
      <p className="text-muted-foreground text-sm text-pretty">
        {EVAL_INCIDENT_KIND_DESCRIPTIONS[kind]}
      </p>
      <IncidentOutcomePills outcomes={incident.outcomes} />
      <div className="flex flex-col gap-1">
        <p className="text-sm text-pretty">
          <span className="text-muted-foreground">What they did: </span>
          {recording.summary}
        </p>
        {recording.unrecordedNote === null ? null : (
          <p className="text-muted-foreground text-xs">
            {recording.unrecordedNote}
          </p>
        )}
        {recording.quotes.map((quote) => (
          <p key={quote} className="text-muted-foreground text-sm italic">
            “{quote}”
          </p>
        ))}
      </div>
      {recording.watchTimes.length === 0 ? null : (
        <div className="flex flex-wrap gap-1.5">
          {recording.watchTimes.map((at, index) => (
            <IncidentMomentButton
              key={at.toISOString()}
              at={at}
              displayTimeZone={displayTimeZone}
              tourTarget={
                isTourCard && index === 0 ? TourTarget.IncidentWatch : null
              }
            />
          ))}
        </div>
      )}
    </article>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Steering's incidents, filterable by outcome; a card shows its full evidence in the pane. */
export function EvalReportIncidents({
  incidents,
  defaultEvidenceId,
  displayTimeZone,
}: EvalReportIncidentsProps) {
  const {
    selectedEvidenceId,
    selectEvidence,
    incidentFilter,
    setIncidentFilter,
  } = useEvalReportUrlState();
  const shown = filterIncidents({ incidents, filter: incidentFilter });
  const tourIncidentKey =
    incidents.find(
      (incident) => describeIncidentRecording(incident).watchTimes.length > 0,
    )?.key ?? null;

  return (
    <section
      id="incidents"
      aria-labelledby="incidents-heading"
      data-tour={TourTarget.EvalReportConcerns}
      className="flex scroll-mt-18 flex-col gap-3"
    >
      <h2
        id="incidents-heading"
        className="flex items-baseline gap-2 text-base font-semibold"
      >
        Incidents
        <span className="text-muted-foreground text-sm font-normal tabular-nums">
          {incidents.length}
        </span>
      </h2>
      {incidents.length === 0 ? null : (
        <IncidentFilterChips
          counts={countIncidentsByFilter(incidents)}
          activeFilter={incidentFilter}
          onSelect={setIncidentFilter}
        />
      )}
      {shown.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {EVAL_INCIDENT_FILTER_EMPTY_NOTES[incidentFilter]}
        </p>
      ) : (
        <ol className="flex flex-col gap-3">
          {shown.map((incident) => {
            const evidenceId = toIncidentEvidenceId(incident.key);
            return (
              <li key={incident.key}>
                <IncidentCard
                  incident={incident}
                  isActive={
                    selectedEvidenceId === null
                      ? evidenceId === defaultEvidenceId
                      : evidenceId === selectedEvidenceId
                  }
                  onSelect={() => selectEvidence(evidenceId)}
                  displayTimeZone={displayTimeZone}
                  isTourCard={incident.key === tourIncidentKey}
                />
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
