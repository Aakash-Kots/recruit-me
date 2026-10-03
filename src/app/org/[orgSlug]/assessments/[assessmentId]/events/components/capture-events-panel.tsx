import { CaretLeft, CaretRight } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CaptureEventLogLines } from "@/app/org/[orgSlug]/assessments/[assessmentId]/events/components/capture-event-log-lines";
import { CaptureEventPageDirection } from "@/lib/enums/capture";
import { OrgSection } from "@/lib/enums/organizations";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { buildCaptureEventLogHref } from "@/lib/helpers/capture/build-capture-event-log-href";
import { toCaptureStreamLabel } from "@/lib/helpers/capture/to-capture-stream-label";
import { cn } from "@/lib/helpers/common/cn";
import { pluralize } from "@/lib/helpers/common/pluralize";
import {
  buildOrgAssessmentRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type {
  BusinessCaptureEventLog,
  CaptureEventCursor,
  CaptureEventLogFilter,
  CaptureEventPageRequest,
} from "@/lib/types/capture";
import { Button } from "@/shadcn-components/button";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { PageHeader } from "@/shared-components/page-header";
import { TerminalLogBox } from "@/shared-components/terminal-log-box";
import { requireWorkspace } from "@/server/organizations";
import { loadBusinessAssessment } from "@/server/services/assessments/load-assessment";
import { listBusinessCaptureEvents } from "@/server/services/capture/list-business-capture-events";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CaptureEventsPanelProps = {
  orgSlug: string;
  assessmentId: string;
  filter: CaptureEventLogFilter;
  /** Null for the newest page. */
  page: CaptureEventPageRequest | null;
};

type EventLogViewProps = {
  orgSlug: string;
  assessmentId: string;
  log: BusinessCaptureEventLog;
  filter: CaptureEventLogFilter;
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

type ToPageStepHrefInput = {
  orgSlug: string;
  assessmentId: string;
  filter: CaptureEventLogFilter;
  direction: CaptureEventPageDirection;
  cursor: CaptureEventCursor | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NO_FILTER: CaptureEventLogFilter = { streamId: null, kind: null };

// Rendered on the server only, so a fixed locale cannot disagree with hydration.
const EVENT_COUNT_FORMAT = new Intl.NumberFormat("en-US");

// The outline toggle group's look, as links: server components cannot call
// `toggleVariants` from its client module.
const FILTER_LINK_BASE_CLASSES =
  "focus-visible:ring-ring/50 inline-flex h-8 cursor-pointer items-center gap-1.5 px-3 text-sm font-medium whitespace-nowrap outline-none focus-visible:z-10 focus-visible:ring-[3px] focus-visible:ring-inset";

const FILTER_LINK_IDLE_CLASSES =
  "bg-background text-muted-foreground hover:bg-muted hover:text-foreground";

const FILTER_LINK_PRESSED_CLASSES = "bg-foreground text-background";

const STREAM_SEGMENT_CLASSES = "border-border border-l first:border-l-0";

const KIND_CHIP_CLASSES =
  "border-border h-6 rounded-full border px-2.5 font-mono text-xs";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toPageStepHref({
  orgSlug,
  assessmentId,
  filter,
  direction,
  cursor,
}: ToPageStepHrefInput): string | null {
  return cursor === null
    ? null
    : buildCaptureEventLogHref({
        orgSlug,
        assessmentId,
        filter,
        page: { direction, cursor },
      });
}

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

// A kind chip narrows the selected stream rather than replacing it, and
// pressing the active chip lets go of the kind.
function EventFilterBar({
  orgSlug,
  assessmentId,
  log,
  filter,
}: EventLogViewProps) {
  const selectedStream = log.streams.find(
    (stream) => stream.id === filter.streamId,
  );
  // The read groups without an order, so ties would swap places between requests.
  const kindCounts = log.kindCounts.toSorted(
    (left, right) =>
      right.count - left.count || left.kind.localeCompare(right.kind),
  );

  return (
    <div className="flex flex-col gap-3">
      <div
        role="group"
        aria-label="Filter by stream"
        className="border-border flex w-fit max-w-full overflow-x-auto rounded-md border"
      >
        <FilterLink
          shapeClassName={STREAM_SEGMENT_CLASSES}
          href={buildCaptureEventLogHref({
            orgSlug,
            assessmentId,
            filter: NO_FILTER,
            page: null,
          })}
          isActive={filter.streamId === null && filter.kind === null}
          label="All"
          count={log.totalCount}
        />
        {log.streams.map((stream) => (
          <FilterLink
            shapeClassName={STREAM_SEGMENT_CLASSES}
            key={stream.id}
            href={buildCaptureEventLogHref({
              orgSlug,
              assessmentId,
              filter: { streamId: stream.id, kind: null },
              page: null,
            })}
            isActive={filter.streamId === stream.id}
            label={toCaptureStreamLabel(stream)}
            count={stream.eventCount}
          />
        ))}
      </div>

      {selectedStream === undefined ? null : (
        <p className="text-muted-foreground text-xs">
          Observes{" "}
          <span className="font-mono">
            {selectedStream.capabilities.join(", ")}
          </span>
        </p>
      )}

      {kindCounts.length === 0 ? null : (
        <div
          role="group"
          aria-label="Filter by kind"
          className="flex flex-wrap gap-2"
        >
          {kindCounts.map(({ kind, count }) => (
            <FilterLink
              shapeClassName={KIND_CHIP_CLASSES}
              key={kind}
              href={buildCaptureEventLogHref({
                orgSlug,
                assessmentId,
                filter: {
                  streamId: filter.streamId,
                  kind: filter.kind === kind ? null : kind,
                },
                page: null,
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

function EventPageSteps({
  orgSlug,
  assessmentId,
  log,
  filter,
}: EventLogViewProps) {
  return (
    <span className="flex items-center gap-2">
      <PageStepLink
        href={toPageStepHref({
          orgSlug,
          assessmentId,
          filter,
          direction: CaptureEventPageDirection.Newer,
          cursor: log.newerCursor,
        })}
      >
        <CaretLeft aria-hidden />
        Newer
      </PageStepLink>
      <PageStepLink
        href={toPageStepHref({
          orgSlug,
          assessmentId,
          filter,
          direction: CaptureEventPageDirection.Older,
          cursor: log.olderCursor,
        })}
      >
        Older
        <CaretRight aria-hidden />
      </PageStepLink>
    </span>
  );
}

function EventLog({ orgSlug, assessmentId, log, filter }: EventLogViewProps) {
  const summary = pluralize(log.matchingCount, "event");
  const streamLabels = Object.fromEntries(
    log.streams.map((stream) => [stream.id, toCaptureStreamLabel(stream)]),
  );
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
      title={summary}
      headerAside={pageSteps}
      footer={
        log.events.length === 0 ? undefined : (
          <div className="flex w-full items-center justify-between gap-3">
            <span>{summary}</span>
            {pageSteps}
          </div>
        )
      }
    >
      <CaptureEventLogLines events={log.events} streamLabels={streamLabels} />
    </TerminalLogBox>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Deliberately raw: one line per stored event, exactly as each source sent it,
// so what was captured can be read before anything is projected from it.
/** Gates access and lays out one assessment's capture events, newest first. */
export async function CaptureEventsPanel({
  orgSlug,
  assessmentId,
  filter,
  page,
}: CaptureEventsPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  const [detail, log] = await Promise.all([
    loadBusinessAssessment({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
      assessmentId,
    }),
    listBusinessCaptureEvents({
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
            href: buildOrgRoute({
              slug: orgSlug,
              section: OrgSection.Assessments,
            }),
          },
          {
            label: detail.candidateName,
            href: buildOrgAssessmentRoute({ slug: orgSlug, assessmentId }),
          },
          { label: "Events", href: null },
        ]}
      />

      <PageHeader
        title="Capture events"
        meta={
          <>
            <p>
              {detail.candidateName} · {detail.briefTitle}
            </p>
            <p className="text-xs">
              {log.scope === null
                ? "Raw capture events, newest first."
                : `Raw capture events, newest first · disclosure v${log.scope.disclosureVersion} · ${log.scope.endedAt === null ? "capturing" : "closed"}`}
            </p>
          </>
        }
      />

      {log.scope === null ? (
        <p className="text-muted-foreground text-sm">
          Nothing is captured until the candidate accepts the assessment.
        </p>
      ) : log.streams.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          No capture streams yet. One opens when the candidate&apos;s agent
          hooks or working-tree snapshots first report in.
        </p>
      ) : (
        <>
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
        </>
      )}
    </div>
  );
}
