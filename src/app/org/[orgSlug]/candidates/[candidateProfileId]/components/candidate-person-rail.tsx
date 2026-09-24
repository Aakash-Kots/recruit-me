import { VideoCamera, Warning } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { CandidateCardRepositories } from "@/app/org/[orgSlug]/candidates/(index)/search/components/candidate-card-repositories";
import { CandidateCardSection } from "@/app/org/[orgSlug]/candidates/(index)/search/components/candidate-card-section";
import { CandidateDetailVerdicts } from "@/app/org/[orgSlug]/candidates/(index)/search/components/candidate-detail-verdicts";
import { CandidateDetailEvidenceLinks } from "@/app/org/[orgSlug]/candidates/(index)/search/components/candidate-detail-evidence-links";
import { CALL_KIND_LABELS } from "@/lib/constants/calls";
import { CANDIDATE_PERSON_TOP_REPOSITORY_LIMIT } from "@/lib/constants/candidates";
import { LEAD_STATUS_LABELS, LEAD_STATUS_TONES } from "@/lib/constants/leads";
import { ClaimVerdict } from "@/lib/enums/claims";
import { LeadStatus } from "@/lib/enums/leads";
import { countClaimVerdicts } from "@/lib/helpers/claims/count-claim-verdicts";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildOrgLeadRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  CandidateEvidence,
  CandidatePersonDetail,
  CandidatePersonLead,
  WorkspaceCandidateCall,
} from "@/lib/types/candidates";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Card, CardContent } from "@/shadcn-components/card";
import { LocalDateTime } from "@/shared-components/local-date-time";
import { StageIndicator } from "@/shared-components/stage-indicator";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidatePersonRailProps = {
  orgSlug: string;
  person: CandidatePersonDetail;
  now: Date;
};

type RolesCardProps = {
  orgSlug: string;
  leads: CandidatePersonLead[];
  now: Date;
};

type NextCallCardProps = {
  orgSlug: string;
  call: WorkspaceCandidateCall;
};

type SignalCardProps = {
  evidence: CandidateEvidence;
  isSearchable: boolean;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Each line opens its lead, where stage moves, calls and notes are worked.
function RolesCard({ orgSlug, leads, now }: RolesCardProps) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">Roles</h2>
        <ul className="-mx-2 flex flex-col gap-1">
          {leads.map((lead) => (
            <li key={lead.leadId}>
              <Link
                href={buildOrgLeadRoute({ slug: orgSlug, leadId: lead.leadId })}
                className="hover:bg-muted focus-visible:ring-ring/50 flex cursor-pointer flex-col gap-1.5 rounded-md px-2 py-2 outline-none focus-visible:ring-[3px]"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">{lead.roleName}</span>
                  {lead.status === LeadStatus.Active ? null : (
                    <StatusLabel
                      tone={LEAD_STATUS_TONES[lead.status]}
                      label={LEAD_STATUS_LABELS[lead.status]}
                    />
                  )}
                </span>
                <StageIndicator
                  stageName={lead.stageName}
                  stageIndex={lead.stageIndex}
                  stageCount={lead.stageCount}
                />
                <span className="text-muted-foreground font-mono text-xs">
                  {pluralize(lead.daysInStage, "day")} in stage ·{" "}
                  {lead.ownerName ?? "Unassigned"} · {pluralize(lead.noteCount, "note")}
                </span>
                {lead.latestNote === null ? null : (
                  <span className="text-muted-foreground flex min-w-0 gap-1.5 text-xs">
                    <span className="truncate italic">“{lead.latestNote.body}”</span>
                    <span className="shrink-0">
                      · {formatTimeDistance({ from: lead.latestNote.createdAt, to: now })} ago
                    </span>
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function NextCallCard({ orgSlug, call }: NextCallCardProps) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-2">
        <h2 className="text-sm font-medium">Next call</h2>
        <Link
          href={buildOrgLeadRoute({ slug: orgSlug, leadId: call.leadId })}
          className="hover:text-primary inline-flex w-fit cursor-pointer items-center gap-1.5 text-sm transition-colors"
        >
          <VideoCamera aria-hidden className="text-muted-foreground size-4 shrink-0" />
          {CALL_KIND_LABELS[call.kind]} · <LocalDateTime value={call.scheduledAt} />
        </Link>
      </CardContent>
    </Card>
  );
}

// What search already established about the person, read back rather than rerun.
// Conflicting claims lead, in the same gray as every verdict: each is a question to ask, not a ruling.
function SignalCard({ evidence, isSearchable }: SignalCardProps) {
  const verdictCounts = countClaimVerdicts(evidence.verdicts);
  const contradicted = evidence.verdicts.filter(
    (verdict) => verdict.verdict === ClaimVerdict.Contradicted,
  );
  const topRepositories = evidence.repositories.slice(0, CANDIDATE_PERSON_TOP_REPOSITORY_LIMIT);
  const hasSignal =
    evidence.verdicts.length > 0 ||
    topRepositories.length > 0 ||
    evidence.citedEvidence.length > 0;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <h2 className="text-sm font-medium">Profile signal</h2>
        {isSearchable ? null : (
          <Alert>
            <Warning />
            <AlertDescription>
              This person has withdrawn from search; what you see is what the
              workspace already had.
            </AlertDescription>
          </Alert>
        )}
        {hasSignal ? null : (
          <p className="text-muted-foreground text-sm">No profile evidence yet.</p>
        )}
        <CandidateDetailVerdicts verdicts={contradicted} />
        {evidence.verdicts.length === 0 ? null : (
          <p className="text-muted-foreground text-sm">
            {verdictCounts[ClaimVerdict.Corroborated]} corroborated ·{" "}
            {verdictCounts[ClaimVerdict.PartiallyCorroborated]} partly corroborated ·{" "}
            {pluralize(evidence.verdicts.length, "claim")}
          </p>
        )}
        {topRepositories.length === 0 ? null : (
          <CandidateCardSection title="Top repositories">
            <CandidateCardRepositories repositories={topRepositories} />
          </CandidateCardSection>
        )}
        {evidence.citedEvidence.length === 0 ? null : (
          <CandidateCardSection title="Cited evidence">
            <CandidateDetailEvidenceLinks citedEvidence={evidence.citedEvidence} />
          </CandidateCardSection>
        )}
      </CardContent>
    </Card>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The side column: the person's roles, their next call, and their profile signal. */
export function CandidatePersonRail({ orgSlug, person, now }: CandidatePersonRailProps) {
  return (
    <div className="flex flex-col gap-6">
      <RolesCard orgSlug={orgSlug} leads={person.leads} now={now} />
      {person.nextCall === null ? null : (
        <NextCallCard orgSlug={orgSlug} call={person.nextCall} />
      )}
      <SignalCard evidence={person.evidence} isSearchable={person.candidate.isSearchable} />
    </div>
  );
}
