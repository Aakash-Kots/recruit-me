import { ArrowSquareOut } from "@phosphor-icons/react/ssr";
import { CALL_KIND_LABELS } from "@/lib/constants/calls";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { CandidateCallView } from "@/lib/types/calls";
import { Card, CardContent } from "@/shadcn-components/card";
import { LocalDateTime } from "@/shared-components/local-date-time";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateCallListProps = {
  title: string;
  emptyMessage: string;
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
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium">
          {CALL_KIND_LABELS[call.kind]} with {call.organizationName}
        </span>
        <span className="text-muted-foreground truncate font-mono text-xs">
          <LocalDateTime value={call.scheduledAt} /> ·{" "}
          {pluralize(call.durationMinutes, "minute")}
        </span>
      </div>

      {isJoinable ? (
        <a
          href={call.meetingUrl}
          target="_blank"
          rel="noreferrer"
          className="text-primary flex cursor-pointer items-center gap-1.5 text-xs hover:underline"
        >
          <ArrowSquareOut aria-hidden className="size-3.5" />
          Join
        </a>
      ) : null}
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One group of the candidate's calls: when, how long, and where to go. */
export function CandidateCallList({
  title,
  emptyMessage,
  calls,
  isJoinable,
}: CandidateCallListProps) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-sm font-medium">{title}</h2>
      <Card>
        <CardContent>
          {calls.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center text-sm">
              {emptyMessage}
            </p>
          ) : (
            <ul className="divide-y">
              {calls.map((call) => (
                <CandidateCallRow
                  key={call.callId}
                  call={call}
                  isJoinable={isJoinable}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
