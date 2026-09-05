"use client";

import Link from "next/link";
import { MoveLeadMenu } from "@/app/org/[orgSlug]/components/move-lead-menu";
import { LeadStatus } from "@/lib/enums/leads";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildOrgLeadRoute } from "@/lib/helpers/routes/build-org-route";
import type { BoardLead } from "@/lib/types/leads";
import type { PipelineStageSummary } from "@/lib/types/pipelines";
import { Badge } from "@/shadcn-components/badge";
import { Card, CardContent } from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LeadCardProps = {
  orgSlug: string;
  lead: BoardLead;
  currentStageId: string;
  stages: PipelineStageSummary[];
  isBusy: boolean;
  onMove: (toStageId: string) => void;
  onSetStatus: (status: LeadStatus) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Days in stage is the one number on the card, because a board is read to find
// who has been waiting on the team rather than the other way round.
/** One person on the board, with the menu that moves or closes them. */
export function LeadCard({
  orgSlug,
  lead,
  currentStageId,
  stages,
  isBusy,
  onMove,
  onSetStatus,
}: LeadCardProps) {
  return (
    <li>
      <Card className={isBusy ? "opacity-60" : undefined}>
        <CardContent className="flex flex-col gap-2 px-3">
          <div className="flex items-start justify-between gap-2">
            <Link
              href={buildOrgLeadRoute({ slug: orgSlug, leadId: lead.leadId })}
              className="hover:text-primary min-w-0 cursor-pointer truncate text-sm font-medium transition-colors"
            >
              {lead.candidate.name}
            </Link>

            <MoveLeadMenu
              currentStageId={currentStageId}
              stages={stages}
              status={LeadStatus.Active}
              isBusy={isBusy}
              onMove={onMove}
              onSetStatus={onSetStatus}
            />
          </div>

          {lead.candidate.headline === null ? null : (
            <p className="text-muted-foreground truncate text-xs">
              {lead.candidate.headline}
            </p>
          )}

          {lead.languages.length === 0 ? null : (
            <div className="flex flex-wrap gap-1">
              {lead.languages.map((language) => (
                <Badge key={language} variant="secondary">
                  {language}
                </Badge>
              ))}
            </div>
          )}

          <span className="text-muted-foreground font-mono text-xs">
            {pluralize(lead.daysInStage, "day")} in stage
          </span>
        </CardContent>
      </Card>
    </li>
  );
}
