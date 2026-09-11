import { ArrowLeft, CaretLeft, CaretRight } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SessionEventTable } from "@/app/org/[orgSlug]/assessments/[assessmentId]/events/components/session-event-table";
import { AssessmentView } from "@/lib/enums/assessments";
import { SessionEventSource } from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  BusinessSessionEventLog,
  SessionEventLogFilter,
} from "@/lib/types/workbench";
import { Badge } from "@/shadcn-components/badge";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { requireWorkspace } from "@/server/organizations";
import { loadBusinessAssessment } from "@/server/services/assessments/load-assessment";
import { listBusinessSessionEvents } from "@/server/services/workbench/list-business-session-events";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SessionEventsPanelProps = {
  orgSlug: string;
  assessmentId: string;
  filter: SessionEventLogFilter;
  /** As asked for; the service clamps it into range. */
  page: number;
};

type BuildEventLogHrefInput = {
  orgSlug: string;
  assessmentId: string;
  filter: SessionEventLogFilter;
  page: number;
};

type EventSplitProps = {
  orgSlug: string;
  assessmentId: string;
  log: BusinessSessionEventLog;
  filter: SessionEventLogFilter;
};

type SplitLinkProps = {
  href: string;
  isActive: boolean;
  label: string;
  count: number;
};

type EventPaginationProps = {
  orgSlug: string;
  assessmentId: string;
  log: BusinessSessionEventLog;
  filter: SessionEventLogFilter;
};

type PageStepLinkProps = {
  /** Null at either end of the log, where there is no page to step to. */
  href: string | null;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_FILTER: SessionEventLogFilter = { source: null, kind: null };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The first page carries no `page` param, so every filter link lands on it.
function buildEventLogHref({
  orgSlug,
  assessmentId,
  filter,
  page,
}: BuildEventLogHrefInput): string {
  const base = buildOrgAssessmentRoute({
    slug: orgSlug,
    assessmentId,
    view: AssessmentView.Events,
  });
  const query = new URLSearchParams({
    ...(filter.source === null ? {} : { source: filter.source }),
    ...(filter.kind === null ? {} : { kind: filter.kind }),
    ...(page === 1 ? {} : { page: String(page) }),
  }).toString();
  return query === "" ? base : `${base}?${query}`;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SplitLink({ href, isActive, label, count }: SplitLinkProps) {
  return (
    <Link href={href} className="cursor-pointer">
      <Badge variant={isActive ? "default" : "outline"} className="font-mono">
        {label}
        <span className={isActive ? "opacity-70" : "text-muted-foreground"}>
          {count}
        </span>
      </Badge>
    </Link>
  );
}

// A kind belongs to exactly one source, so each filter replaces the other rather
// than narrowing it.
function EventSplit({ orgSlug, assessmentId, log, filter }: EventSplitProps) {
  const sourceCounts = Object.values(SessionEventSource).map((source) => ({
    source,
    count: log.counts
      .filter((entry) => entry.source === source)
      .reduce((sum, entry) => sum + entry.count, 0),
  }));

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">By source</h2>
          <div className="flex flex-wrap gap-2">
            <SplitLink
              href={buildEventLogHref({
                orgSlug,
                assessmentId,
                filter: NO_FILTER,
                page: 1,
              })}
              isActive={filter.source === null && filter.kind === null}
              label="all events"
              count={log.totalCount}
            />
            {sourceCounts.map(({ source, count }) => (
              <SplitLink
                key={source}
                href={buildEventLogHref({
                  orgSlug,
                  assessmentId,
                  filter: { source, kind: null },
                  page: 1,
                })}
                isActive={filter.source === source}
                label={source}
                count={count}
              />
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">By kind</h2>
          {log.counts.length === 0 ? (
            <p className="text-muted-foreground text-sm">No events yet</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {log.counts.map(({ kind, count }) => (
                <SplitLink
                  key={kind}
                  href={buildEventLogHref({
                    orgSlug,
                    assessmentId,
                    filter: { source: null, kind },
                    page: 1,
                  })}
                  isActive={filter.kind === kind}
                  label={kind}
                  count={count}
                />
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function PageStepLink({ href, children }: PageStepLinkProps) {
  if (href === null) {
    return (
      <Button type="button" variant="outline" size="sm" disabled>
        {children}
      </Button>
    );
  }

  return (
    <Button asChild variant="outline" size="sm" className="cursor-pointer">
      <Link href={href}>{children}</Link>
    </Button>
  );
}

function EventPagination({
  orgSlug,
  assessmentId,
  log,
  filter,
}: EventPaginationProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground font-mono text-xs">
        Page {log.page} of {log.pageCount} · {pluralize(log.matchingCount, "event")}
      </span>
      <div className="flex items-center gap-2">
        <PageStepLink
          href={
            log.page > 1
              ? buildEventLogHref({
                  orgSlug,
                  assessmentId,
                  filter,
                  page: log.page - 1,
                })
              : null
          }
        >
          <CaretLeft aria-hidden />
          Newer
        </PageStepLink>
        <PageStepLink
          href={
            log.page < log.pageCount
              ? buildEventLogHref({
                  orgSlug,
                  assessmentId,
                  filter,
                  page: log.page + 1,
                })
              : null
          }
        >
          Older
          <CaretRight aria-hidden />
        </PageStepLink>
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Deliberately raw: one row per stored event, so the split between sources and
// kinds can be read before anything is rolled up from it.
/** Gates access and lays out one workbench's session events, newest first. */
export async function SessionEventsPanel({
  orgSlug,
  assessmentId,
  filter,
  page,
}: SessionEventsPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  const [detail, log] = await Promise.all([
    loadBusinessAssessment({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      assessmentId,
    }),
    listBusinessSessionEvents({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      assessmentId,
      filter,
      page,
    }),
  ]).catch((error: unknown) => {
    if (error instanceof AssessmentNotFoundError) notFound();
    throw error;
  });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link
          href={buildOrgAssessmentRoute({ slug: orgSlug, assessmentId })}
          className="text-muted-foreground hover:text-foreground flex w-fit cursor-pointer items-center gap-1.5 text-sm transition-colors"
        >
          <ArrowLeft aria-hidden className="size-3.5" />
          Back to assessment
        </Link>
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            Workbench events
          </h1>
          <span className="text-muted-foreground text-sm">
            {detail.candidateName} · {detail.briefTitle}
          </span>
        </div>
        <span className="text-muted-foreground text-xs">
          Raw session events, newest first. A temporary view until session
          metrics arrive.
        </span>
      </div>

      <EventSplit
        orgSlug={orgSlug}
        assessmentId={assessmentId}
        log={log}
        filter={filter}
      />

      <Card>
        <CardContent className="flex flex-col gap-4">
          <EventPagination
            orgSlug={orgSlug}
            assessmentId={assessmentId}
            log={log}
            filter={filter}
          />
          <SessionEventTable events={log.events} />
          {log.events.length === 0 ? null : (
            <EventPagination
              orgSlug={orgSlug}
              assessmentId={assessmentId}
              log={log}
              filter={filter}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
