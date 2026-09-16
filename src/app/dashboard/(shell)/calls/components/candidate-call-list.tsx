import type { Icon } from "@phosphor-icons/react";
import { ArrowSquareOut, VideoCamera } from "@phosphor-icons/react/ssr";
import { CALL_KIND_LABELS } from "@/lib/constants/calls";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { CandidateCallView } from "@/lib/types/calls";
import { Button } from "@/shadcn-components/button";
import { EmptyState } from "@/shared-components/empty-state";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";
import { LocalDateTime } from "@/shared-components/local-date-time";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateCallListProps = {
  title: string;
  emptyIcon: Icon;
  emptyTitle: string;
  emptyDescription: string;
  calls: CandidateCallView[];
  /** Only what is still ahead is worth handing someone a link to. */
  isJoinable: boolean;
};

type CandidateCallRowProps = {
  call: CandidateCallView;
  isJoinable: boolean;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CandidateCallRow({ call, isJoinable }: CandidateCallRowProps) {
  return (
    <ListBoxRow>
      <VideoCamera aria-hidden className="text-muted-foreground size-4 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">
          {CALL_KIND_LABELS[call.kind]} with {call.organizationName}
        </span>
        <span className="text-muted-foreground truncate font-mono text-xs">
          <LocalDateTime value={call.scheduledAt} /> ·{" "}
          {pluralize(call.durationMinutes, "minute")}
        </span>
      </div>

      {isJoinable ? (
        <Button variant="outline" size="sm" asChild>
          <a href={call.meetingUrl} target="_blank" rel="noreferrer">
            <ArrowSquareOut aria-hidden />
            Join
          </a>
        </Button>
      ) : null}
    </ListBoxRow>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One group of the candidate's calls: when, how long, and where to go. */
export function CandidateCallList({
  title,
  emptyIcon,
  emptyTitle,
  emptyDescription,
  calls,
  isJoinable,
}: CandidateCallListProps) {
  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title={title}
        count={calls.length}
      />
      {calls.length === 0 ? (
        <EmptyState
          icon={emptyIcon}
          title={emptyTitle}
          description={emptyDescription}
          placement={EmptyStatePlacement.InBox}
        />
      ) : (
        <ListBoxRows>
          {calls.map((call) => (
            <CandidateCallRow
              key={call.callId}
              call={call}
              isJoinable={isJoinable}
            />
          ))}
        </ListBoxRows>
      )}
    </ListBox>
  );
}
