"use client";

import { Plus, WarningCircle } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { shortlistCandidate } from "@/app/org/[orgSlug]/actions";
import { LEAD_STATUS_LABELS, LEAD_STATUS_TONES } from "@/lib/constants/leads";
import { LeadStatus } from "@/lib/enums/leads";
import { StatusTone } from "@/lib/enums/status";
import { buildOrgLeadRoute } from "@/lib/helpers/routes/build-org-route";
import type { CandidateLeadSummary } from "@/lib/types/leads";
import type { ShortlistContext } from "@/lib/types/pipelines";
import { Button } from "@/shadcn-components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";
import { AlertBanner } from "@/shared-components/alert-banner";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ShortlistControlProps = {
  candidateProfileId: string;
  shortlist: ShortlistContext;
  /** The pipelines this person is already in, as the card knows them. */
  leads: CandidateLeadSummary[];
  onShortlisted: (lead: CandidateLeadSummary) => void;
};

type ExistingLeadBadgesProps = {
  orgSlug: string;
  leads: CandidateLeadSummary[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SHORTLIST_NETWORK_ERROR_COPY =
  "Couldn't add them to the pipeline. Check your connection and try again.";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A badge per pipeline rather than a count: which process somebody is in is the
// fact a recruiter is scanning for, and it is also the link into that lead.
/** Where this person already stands, one badge per pipeline. */
function ExistingLeadBadges({ orgSlug, leads }: ExistingLeadBadgesProps) {
  return leads.map((lead) => (
    <Link
      key={lead.leadId}
      href={buildOrgLeadRoute({ slug: orgSlug, leadId: lead.leadId })}
      className="focus-visible:ring-ring/50 cursor-pointer rounded-full outline-none focus-visible:ring-[3px]"
    >
      <StatusLabel
        tone={LEAD_STATUS_TONES[lead.status]}
        label={`${lead.pipelineName} · ${
          lead.status === LeadStatus.Active
            ? lead.stageName
            : LEAD_STATUS_LABELS[lead.status]
        }`}
      />
    </Link>
  ));
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Pending rather than optimistic: only the server can say which stage the lead
// lands in, and a badge naming the wrong stage would have to be taken back.
/** Shows where a candidate already stands, and puts them into one more pipeline. */
export function ShortlistControl({
  candidateProfileId,
  shortlist,
  leads,
  onShortlisted,
}: ShortlistControlProps) {
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const takenPipelineIds = new Set(leads.map((lead) => lead.pipelineId));
  const available = shortlist.pipelines.filter(
    (pipeline) => !takenPipelineIds.has(pipeline.id),
  );

  async function handleShortlist(pipelineId: string) {
    setIsBusy(true);
    setErrorMessage(null);

    // The action rejects, rather than returning !ok, when the request never
    // reaches the server; without the catch the button would stay "Adding…".
    try {
      const result = await shortlistCandidate({
        organizationId: shortlist.organizationId,
        pipelineId,
        candidateProfileId,
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }
      onShortlisted(result.data);
    } catch {
      setErrorMessage(SHORTLIST_NETWORK_ERROR_COPY);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1.5 md:items-end">
      <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
        <ExistingLeadBadges orgSlug={shortlist.orgSlug} leads={leads} />

        {available.length > 0 ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                className="cursor-pointer"
              >
                <Plus aria-hidden className="size-3.5" />
                {isBusy ? "Adding…" : "Add to pipeline"}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {available.map((pipeline) => (
                <DropdownMenuItem
                  key={pipeline.id}
                  className="cursor-pointer"
                  onSelect={() => handleShortlist(pipeline.id)}
                >
                  {pipeline.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>

      {errorMessage === null ? null : (
        <AlertBanner tone={StatusTone.Red} icon={WarningCircle}>
          {errorMessage}
        </AlertBanner>
      )}
    </div>
  );
}
