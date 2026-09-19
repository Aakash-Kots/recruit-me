import { CaretLeft, CaretRight } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SessionEventLogLines } from "@/app/org/[orgSlug]/assessments/[assessmentId]/events/components/session-event-log-lines";
import { OrgSection } from "@/lib/enums/organizations";
import { SessionEventSource } from "@/lib/enums/workbench";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { cn } from "@/lib/helpers/common/cn";
import { pluralize } from "@/lib/helpers/common/pluralize";
import {
  buildOrgAssessmentRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import { buildSessionEventLogHref } from "@/lib/helpers/workbench/build-session-event-log-href";
import { countSessionEventsBySource } from "@/lib/helpers/workbench/count-session-events-by-source";
import type {
  BusinessSessionEventLog,
  SessionEventLogFilter,
} from "@/lib/types/workbench";
import { Button } from "@/shadcn-components/button";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { PageHeader } from "@/shared-components/page-header";
import { TerminalLogBox } from "@/shared-components/terminal-log-box";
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

type EventLogViewProps = {
  orgSlug: string;
  assessmentId: string;
  log: BusinessSessionEventLog;
  filter: SessionEventLogFilter;
};

type FilterLinkProps = {
  href: string;
  isActive: boolean;
  label: string;
  count: number;
  /** The segment or chip shape, layered over the shared link look. */
  shapeClassName: string;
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

// Server first: its events are the only ones a candidate cannot forge.
const SOURCE_FILTER_ORDER: readonly SessionEventSource[] = [
  SessionEventSource.Server,
  SessionEventSource.Daemon,
  SessionEventSource.Browser,
  SessionEventSource.Harness,
];

// Rendered on the server only, so a fixed locale cannot disagree with hydration.
const EVENT_COUNT_FORMAT = new Intl.NumberFormat("en-US");

// The outline toggle group's look, as links: server components cannot call
// `toggleVariants` from its client module.
const FILTER_LINK_BASE_CLASSES =
  "focus-visible:ring-ring/50 inline-flex h-8 cursor-pointer items-center gap-1.5 px-3 text-sm font-medium whitespace-nowrap outline-none focus-visible:z-10 focus-visible:ring-[3px] focus-visible:ring-inset";

const FILTER_LINK_IDLE_CLASSES =
  "bg-background text-muted-foreground hover:bg-muted hover:text-foreground";

const FILTER_LINK_PRESSED_CLASSES = "bg-foreground text-background";

const SOURCE_SEGMENT_CLASSES = "border-border border-l first:border-l-0";

const KIND_CHIP_CLASSES =
  "border-border h-6 rounded-full border px-2.5 font-mono text-xs";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function FilterLink({
  href,
  isActive,
  label,
  count,
  shapeClassName,
}: FilterLinkProps) {
  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        FILTER_LINK_BASE_CLASSES,
        shapeClassName,
        isActive ? FILTER_LINK_PRESSED_CLASSES : FILTER_LINK_IDLE_CLASSES,
      )}
    >
      {label}
      <span className={isActive ? "opacity-70" : "text-muted-foreground"}>
        {EVENT_COUNT_FORMAT.format(count)}
      </span>
    </Link>
  );
}

// A kind belongs to exactly one source, so each filter replaces the other rather
// than narrowing it.
function EventFilterBar({ orgSlug, assessmentId, log, filter }: EventLogViewProps) {
  const sourceCounts = countSessionEventsBySource(log.counts);
  // The read orders by count alone, so ties would swap places between requests.
  const kindCounts = log.counts.toSorted(
    (left, right) => right.count - left.count || left.kind.localeCompare(right.kind),
  );

  return (
    <div className="flex flex-col gap-3">
      <div
        role="group"
        aria-label="Filter by source"
        className="border-border flex w-fit max-w-full overflow-x-auto rounded-md border"
      >
        <FilterLink
          shapeClassName={SOURCE_SEGMENT_CLASSES}
          href={buildSessionEventLogHref({
            orgSlug,
            assessmentId,
            filter: NO_FILTER,
            page: 1,
          })}
          isActive={filter.source === null && filter.kind === null}
          label="All"
          count={log.totalCount}
        />
        {SOURCE_FILTER_ORDER.map((source) => (
          <FilterLink
            shapeClassName={SOURCE_SEGMENT_CLASSES}
            key={source}
            href={buildSessionEventLogHref({
              orgSlug,
              assessmentId,
              filter: { source, kind: null },
              page: 1,
            })}
            isActive={filter.source === source}
            label={source}
            count={sourceCounts[source]}
          />
        ))}
      </div>

      {log.counts.length === 0 ? (
        <p className="text-muted-foreground text-sm">No events yet</p>
      ) : (
        <div
          role="group"
          aria-label="Filter by kind"
          className="flex flex-wrap gap-2"
        >
          {kindCounts.map(({ kind, count }) => (
            <FilterLink
              shapeClassName={KIND_CHIP_CLASSES}
              key={kind}
              href={buildSessionEventLogHref({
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

function EventPageSteps({ orgSlug, assessmentId, log, filter }: EventLogViewProps) {
  return (
    <span className="flex items-center gap-2">
      <PageStepLink
        href={
          log.page > 1
            ? buildSessionEventLogHref({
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
            ? buildSessionEventLogHref({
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
    </span>
  );
}

function EventLog({ orgSlug, assessmentId, log, filter }: EventLogViewProps) {
  const pageSummary = `Page ${log.page} of ${log.pageCount} · ${pluralize(log.matchingCount, "event")}`;
  const pageSteps = (
    <EventPageSteps
      orgSlug={orgSlug}
      assessmentId={assessmentId}
      log={log}
      filter={filter}
    />
  );

  return (
    <TerminalLogBox
      title={pageSummary}
      headerAside={pageSteps}
      footer={
        log.events.length === 0 ? undefined : (
          <div className="flex w-full items-center justify-between gap-3">
            <span>{pageSummary}</span>
            {pageSteps}
          </div>
        )
      }
    >
      <SessionEventLogLines events={log.events} />
    </TerminalLogBox>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Deliberately raw: one line per stored event, so the split between sources and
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
    <div className="flex w-full flex-col gap-6">
      <BreadcrumbTrailSetter
        items={[
          {
            label: "Assessments",
            href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Assessments }),
          },
          {
            label: detail.candidateName,
            href: buildOrgAssessmentRoute({ slug: orgSlug, assessmentId }),
          },
          { label: "Events", href: null },
        ]}
      />

      <PageHeader
        title="Workbench events"
        meta={
          <>
            <p>
              {detail.candidateName} · {detail.briefTitle}
            </p>
            <p className="text-xs">Raw session events, newest first.</p>
          </>
        }
      />

      <EventFilterBar
        orgSlug={orgSlug}
        assessmentId={assessmentId}
        log={log}
        filter={filter}
      />

      <EventLog
        orgSlug={orgSlug}
        assessmentId={assessmentId}
        log={log}
        filter={filter}
      />
    </div>
  );
}
