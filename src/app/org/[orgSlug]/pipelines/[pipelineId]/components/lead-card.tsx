"use client";

import Link from "next/link";
import { MoveLeadMenu } from "@/app/org/[orgSlug]/components/move-lead-menu";
import { AvatarSize } from "@/lib/enums/avatar";
import { LeadStatus, MoveLeadMenuTriggerKind } from "@/lib/enums/leads";
import { StatusTone } from "@/lib/enums/status";
import { cn } from "@/lib/helpers/common/cn";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildOrgLeadRoute } from "@/lib/helpers/routes/build-org-route";
import type { BoardLead } from "@/lib/types/leads";
import type { PipelineStageSummary } from "@/lib/types/pipelines";
import { StatusLabel } from "@/shared-components/status-label";
import { UserAvatar } from "@/shared-components/user-avatar";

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
    <li
      aria-busy={isBusy}
      className={cn(
        "border-border bg-background flex flex-col gap-2 rounded-md border p-3 transition-opacity",
        isBusy && "opacity-60",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <UserAvatar
            name={lead.candidate.name}
            image={lead.candidate.image}
            size={AvatarSize.Sm}
          />
          <Link
            href={buildOrgLeadRoute({ slug: orgSlug, leadId: lead.leadId })}
            className="hover:text-primary focus-visible:ring-ring/50 min-w-0 cursor-pointer truncate rounded-sm text-sm font-semibold outline-none focus-visible:ring-[3px]"
          >
            {lead.candidate.name}
          </Link>
        </div>

        <MoveLeadMenu
          trigger={{ kind: MoveLeadMenuTriggerKind.Icon }}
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
            <StatusLabel key={language} tone={StatusTone.Gray} label={language} />
          ))}
        </div>
      )}

      <span className="text-muted-foreground text-xs tabular-nums">
        {pluralize(lead.daysInStage, "day")} in stage
      </span>
    </li>
  );
}
