import { Warning } from "@phosphor-icons/react/ssr";
import { CandidateCardRepositories } from "@/app/org/[orgSlug]/candidates/(index)/search/components/candidate-card-repositories";
import { CandidateCardSection } from "@/app/org/[orgSlug]/candidates/(index)/search/components/candidate-card-section";
import { CandidateDetailEvidenceLinks } from "@/app/org/[orgSlug]/candidates/(index)/search/components/candidate-detail-evidence-links";
import { CandidateDetailVerdicts } from "@/app/org/[orgSlug]/candidates/(index)/search/components/candidate-detail-verdicts";
import { buildCandidateFacts } from "@/lib/helpers/search/build-candidate-facts";
import type {
  SearchTerminalEvidence,
  SearchTerminalRepository,
  SearchTerminalVerdict,
} from "@/lib/schemas";
import type { LeadCandidateSummary } from "@/lib/types/leads";
import type { CandidateFactsSource } from "@/lib/types/search-terminal";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Card, CardContent } from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LeadProfilePanelProps = {
  candidate: LeadCandidateSummary;
  verdicts: SearchTerminalVerdict[];
  repositories: SearchTerminalRepository[];
  citedEvidence: SearchTerminalEvidence[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The same verdicts and repositories search rendered, read back rather than
// recomputed: nothing on this page runs a model, so opening a lead costs a read.
/** The person behind the lead, with the evidence the workspace already has. */
export function LeadProfilePanel({
  candidate,
  verdicts,
  repositories,
  citedEvidence,
}: LeadProfilePanelProps) {
  const factsSource: CandidateFactsSource = {
    headline: candidate.headline,
    location: candidate.location,
    yearsExperience: candidate.yearsExperience,
    repositories,
  };
  const facts = buildCandidateFacts(factsSource);

  return (
    <Card>
      <CardContent className="flex flex-col gap-6">
        {candidate.isSearchable ? null : (
          <Alert>
            <Warning />
            <AlertDescription>
              This person has withdrawn from search; what you see is what the
              workspace already had.
            </AlertDescription>
          </Alert>
        )}

        {facts.length === 0 ? null : (
          <p className="text-muted-foreground text-sm">{facts.join(" · ")}</p>
        )}

        {verdicts.length === 0 ? null : (
          <CandidateCardSection title="Verified claims">
            <CandidateDetailVerdicts verdicts={verdicts} />
          </CandidateCardSection>
        )}

        {repositories.length === 0 ? null : (
          <CandidateCardSection title="Repositories">
            <CandidateCardRepositories repositories={repositories} />
          </CandidateCardSection>
        )}

        {citedEvidence.length === 0 ? null : (
          <CandidateCardSection title="Cited evidence">
            <CandidateDetailEvidenceLinks citedEvidence={citedEvidence} />
          </CandidateCardSection>
        )}
      </CardContent>
    </Card>
  );
}
