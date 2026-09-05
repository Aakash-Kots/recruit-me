"use client";

import { Plus } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { shortlistCandidate } from "@/app/org/[orgSlug]/actions";
import { LEAD_STATUS_LABELS } from "@/lib/constants/leads";
import { LeadStatus } from "@/lib/enums/leads";
import { buildOrgLeadRoute } from "@/lib/helpers/routes/build-org-route";
import type { CandidateLeadSummary } from "@/lib/types/leads";
import type { ShortlistContext } from "@/lib/types/pipelines";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Badge } from "@/shadcn-components/badge";
import { Button } from "@/shadcn-components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";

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
/* Sub-components */
// /////////////////////////////////////////////

// A badge per pipeline rather than a count: which process somebody is in is the
// fact a recruiter is scanning for, and it is also the link into that lead.
/** Where this person already stands, one badge per pipeline. */
function ExistingLeadBadges({ orgSlug, leads }: ExistingLeadBadgesProps) {
  return leads.map((lead) => (
    <Link key={lead.leadId} href={buildOrgLeadRoute({ slug: orgSlug, leadId: lead.leadId })}>
      <Badge
        variant={lead.status === LeadStatus.Active ? "secondary" : "outline"}
        className="cursor-pointer"
      >
        {lead.pipelineName} ·{" "}
        {lead.status === LeadStatus.Active
          ? lead.stageName
          : LEAD_STATUS_LABELS[lead.status]}
      </Badge>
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

    const result = await shortlistCandidate({
      organizationId: shortlist.organizationId,
      pipelineId,
      candidateProfileId,
    });

    setIsBusy(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }
    onShortlisted(result.data);
  }

  return (
    <div className="flex shrink-0 flex-col items-end gap-1.5">
      <div className="flex flex-wrap items-center justify-end gap-1.5">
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
                {isBusy ? "Adding…" : "Shortlist"}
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
        <Alert variant="destructive">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
