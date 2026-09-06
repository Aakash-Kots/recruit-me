import { PullRequestChecks } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/pull-request-checks";
import { PULL_REQUEST_STATE_LABELS } from "@/lib/constants/assessments";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import type { AssessmentPullRequestView } from "@/lib/types/assessments";
import { Badge } from "@/shadcn-components/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shadcn-components/table";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PullRequestTableProps = {
  pullRequests: readonly AssessmentPullRequestView[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Drafts are listed but flagged rather than hidden: the metrics exclude them, so
// a missing row would read as a pull request nobody recorded.
/** Every pull request of an assessment, with its size, checks and reviews. */
export function PullRequestTable({ pullRequests }: PullRequestTableProps) {
  if (pullRequests.length === 0) {
    return <p className="text-muted-foreground text-sm">No pull requests yet</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>#</TableHead>
          <TableHead>Title</TableHead>
          <TableHead>Lines</TableHead>
          <TableHead>Files</TableHead>
          <TableHead>Commits</TableHead>
          <TableHead>Checks</TableHead>
          <TableHead>Reviews</TableHead>
          <TableHead>Opened</TableHead>
          <TableHead>Merged</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {pullRequests.map((pullRequest) => (
          <TableRow key={pullRequest.number}>
            <TableCell className="font-mono">
              <a
                href={pullRequest.htmlUrl}
                target="_blank"
                rel="noreferrer"
                className="text-primary cursor-pointer hover:underline"
              >
                {pullRequest.number}
              </a>
            </TableCell>
            <TableCell>
              <div className="flex flex-col gap-1">
                <span>{pullRequest.title}</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground text-xs">
                    {PULL_REQUEST_STATE_LABELS[pullRequest.state]}
                  </span>
                  {pullRequest.isDraft ? (
                    <Badge variant="outline" className="text-muted-foreground">
                      Draft
                    </Badge>
                  ) : null}
                </div>
              </div>
            </TableCell>
            <TableCell className="font-mono whitespace-nowrap">
              +{pullRequest.additions} −{pullRequest.deletions}
            </TableCell>
            <TableCell className="font-mono">
              {pullRequest.changedFileCount}
            </TableCell>
            <TableCell className="font-mono">
              {pullRequest.commitCount}
            </TableCell>
            <TableCell>
              <PullRequestChecks
                verdict={pullRequest.ciVerdict}
                checkRuns={pullRequest.checkRuns}
              />
            </TableCell>
            <TableCell>
              {pullRequest.changesRequestedCount > 0 ? (
                <Badge variant="destructive">
                  {pullRequest.changesRequestedCount} changes requested
                </Badge>
              ) : (
                <span className="font-mono">{pullRequest.reviewCount}</span>
              )}
            </TableCell>
            <TableCell className="text-muted-foreground whitespace-nowrap">
              {formatCalendarDate(pullRequest.openedAt)}
            </TableCell>
            <TableCell className="text-muted-foreground whitespace-nowrap">
              {pullRequest.mergedAt === null
                ? "—"
                : formatCalendarDate(pullRequest.mergedAt)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
