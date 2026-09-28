import { Warning } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { CandidateCardRepositories } from "@/app/org/[orgSlug]/search/components/candidate-card-repositories";
import { CandidateCardSection } from "@/app/org/[orgSlug]/search/components/candidate-card-section";
import { CandidateDetailVerdicts } from "@/app/org/[orgSlug]/search/components/candidate-detail-verdicts";
import { CandidateDetailEvidenceLinks } from "@/app/org/[orgSlug]/search/components/candidate-detail-evidence-links";
import {
  ASSESSMENT_STATUS_LABELS_BY_AUDIENCE,
  ASSESSMENT_STATUS_TONES,
} from "@/lib/constants/assessments";
import { CANDIDATE_PERSON_TOP_REPOSITORY_LIMIT } from "@/lib/constants/candidates";
import { ROLE_CANDIDATE_STATUS_LABELS, ROLE_CANDIDATE_STATUS_TONES } from "@/lib/constants/role-candidates";
import { DashboardAudience } from "@/lib/enums/assessments";
import { ClaimVerdict } from "@/lib/enums/claims";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { countClaimVerdicts } from "@/lib/helpers/claims/count-claim-verdicts";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildOrgRoleCandidateRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  CandidateEvidence,
  CandidatePersonDetail,
  CandidatePersonRoleCandidate,
} from "@/lib/types/candidates";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Card, CardContent } from "@/shadcn-components/card";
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
  roleCandidates: CandidatePersonRoleCandidate[];
  now: Date;
};

type SignalCardProps = {
  evidence: CandidateEvidence;
  isSearchable: boolean;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Each line opens its role candidate, where the decision and notes are worked.
function RolesCard({ orgSlug, roleCandidates, now }: RolesCardProps) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">Roles</h2>
        <ul className="-mx-2 flex flex-col gap-1">
          {roleCandidates.map((roleCandidate) => (
            <li key={roleCandidate.roleCandidateId}>
              <Link
                href={buildOrgRoleCandidateRoute({ slug: orgSlug, roleCandidateId: roleCandidate.roleCandidateId })}
                className="hover:bg-muted focus-visible:ring-ring/50 flex cursor-pointer flex-col gap-1.5 rounded-md px-2 py-2 outline-none focus-visible:ring-[3px]"
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">{roleCandidate.roleName}</span>
                  {roleCandidate.status === RoleCandidateStatus.Active ? null : (
                    <StatusLabel
                      tone={ROLE_CANDIDATE_STATUS_TONES[roleCandidate.status]}
                      label={ROLE_CANDIDATE_STATUS_LABELS[roleCandidate.status]}
                    />
                  )}
                </span>
                {roleCandidate.latestAssessmentStatus === null ? (
                  <span className="text-muted-foreground text-xs">No assessment yet</span>
                ) : (
                  <span className="flex">
                    <StatusLabel
                      tone={
                        ASSESSMENT_STATUS_TONES[DashboardAudience.Business][
                          roleCandidate.latestAssessmentStatus
                        ]
                      }
                      label={
                        ASSESSMENT_STATUS_LABELS_BY_AUDIENCE[DashboardAudience.Business][
                          roleCandidate.latestAssessmentStatus
                        ]
                      }
                    />
                  </span>
                )}
                <span className="text-muted-foreground font-mono text-xs">
                  {roleCandidate.ownerName ?? "Unassigned"} · {pluralize(roleCandidate.noteCount, "note")}
                </span>
                {roleCandidate.latestNote === null ? null : (
                  <span className="text-muted-foreground flex min-w-0 gap-1.5 text-xs">
                    <span className="truncate italic">“{roleCandidate.latestNote.body}”</span>
                    <span className="shrink-0">
                      · {formatTimeDistance({ from: roleCandidate.latestNote.createdAt, to: now })} ago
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

/** The side column: the person's roles and their profile signal. */
export function CandidatePersonRail({ orgSlug, person, now }: CandidatePersonRailProps) {
  return (
    <div className="flex flex-col gap-6">
      <RolesCard orgSlug={orgSlug} roleCandidates={person.roleCandidates} now={now} />
      <SignalCard evidence={person.evidence} isSearchable={person.candidate.isSearchable} />
    </div>
  );
}
