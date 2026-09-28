import type { Icon } from "@phosphor-icons/react";
import {
  CheckCircle,
  Circle,
  Clock,
  PaperPlaneTilt,
  Prohibit,
  Trophy,
  XCircle,
} from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { AssessmentStatus, DashboardAudience } from "@/lib/enums/assessments";
import { AvatarSize } from "@/lib/enums/avatar";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { StatusTone } from "@/lib/enums/status";
import { TerminalLogKindTone } from "@/lib/enums/terminal-log";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";
import { Button } from "@/shadcn-components/button";
import { Textarea } from "@/shadcn-components/textarea";
import { AssessmentStatusLabel } from "@/shared-components/assessment-status-label";
import { BreadcrumbTrail } from "@/shared-components/breadcrumb-trail";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { MetadataRow, MetadataSection, MetadataSidebar } from "@/shared-components/metadata-sidebar";
import { PageHeader } from "@/shared-components/page-header";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { StatusLabel } from "@/shared-components/status-label";
import { TerminalCaret } from "@/shared-components/terminal-caret";
import { TerminalLogBox, TerminalLogLine } from "@/shared-components/terminal-log-box";
import { Timeline, TimelineComment, TimelineEvent } from "@/shared-components/timeline";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type KitTimelineEventFixture = {
  tone: StatusTone;
  icon: Icon;
  occurredAt: Date;
  children: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const KIT_AVATAR_IMAGE_URL = "https://avatars.githubusercontent.com/u/9919?v=4";

const BREADCRUMB_ONE_ITEM: BreadcrumbItem[] = [{ label: "Assessments", href: null }];

const BREADCRUMB_THREE_ITEMS: BreadcrumbItem[] = [
  { label: "northwind", href: "/org/northwind" },
  { label: "Roles", href: "/org/northwind/roles" },
  { label: "Ada Lovelace", href: null },
];

const BREADCRUMB_FIVE_ITEMS: BreadcrumbItem[] = [
  { label: "northwind", href: "/org/northwind" },
  { label: "Roles", href: "/org/northwind/roles" },
  { label: "Backend Engineers", href: "/org/northwind/roles/backend" },
  { label: "Ada Lovelace", href: "/org/northwind/role-candidates/ada" },
  { label: "Assessment", href: null },
];

const TIMELINE_EVENT_FIXTURES: readonly KitTimelineEventFixture[] = [
  { tone: StatusTone.Green, icon: CheckCircle, occurredAt: new Date("2026-09-01T10:00:00Z"), children: "Candidate added" },
  { tone: StatusTone.Amber, icon: Clock, occurredAt: new Date("2026-09-02T10:00:00Z"), children: "Assessment invited" },
  { tone: StatusTone.Purple, icon: Trophy, occurredAt: new Date("2026-09-05T10:00:00Z"), children: "Moved to Offer" },
  { tone: StatusTone.Red, icon: XCircle, occurredAt: new Date("2026-09-06T10:00:00Z"), children: "Declined the offer" },
  { tone: StatusTone.Gray, icon: Circle, occurredAt: new Date("2026-09-07T10:00:00Z"), children: "Candidate withdrawn" },
];

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** PageHeader with a leading avatar, a status dot, a meta sentence, a description, and two icon actions. */
export function KitPageHeaderSection() {
  return (
    <PageHeader
      title="Ada Lovelace"
      leading={<UserAvatar name="Ada Lovelace" image={KIT_AVATAR_IMAGE_URL} size={AvatarSize.Lg} />}
      status={{ tone: StatusTone.Green, label: "Active" }}
      meta="Senior Backend · Sourced from search · Added Sep 1, 2026"
      description="Built the payments ledger at a Series B fintech and led its migration off a monolith; strongest on Postgres and queue-backed services."
      actions={
        <>
          <GlassIconButton variant={GlassIconButtonVariant.Secondary} label="Reject">
            <Prohibit aria-hidden />
          </GlassIconButton>
          <GlassIconButton variant={GlassIconButtonVariant.Primary} label="Issue assessment">
            <PaperPlaneTilt aria-hidden />
          </GlassIconButton>
        </>
      }
    />
  );
}

/** BreadcrumbTrail at one, three, and five items, the last with a null href. */
export function KitBreadcrumbSection() {
  return (
    <div className="flex flex-col gap-3">
      <BreadcrumbTrail items={BREADCRUMB_ONE_ITEM} />
      <BreadcrumbTrail items={BREADCRUMB_THREE_ITEMS} />
      <BreadcrumbTrail items={BREADCRUMB_FIVE_ITEMS} />
    </div>
  );
}

/** A Timeline of events, a comment, and a composer, beside a MetadataSidebar. */
export function KitTimelineSection() {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <Timeline>
        {TIMELINE_EVENT_FIXTURES.map((event) => (
          <TimelineEvent key={event.children} icon={event.icon} tone={event.tone} occurredAt={event.occurredAt}>
            {event.children}
          </TimelineEvent>
        ))}
        <TimelineComment
          author={{ name: "Ada Lovelace", image: null }}
          meta="commented 2 days ago"
          actions={
            <Button variant="ghost" size="sm">
              Edit
            </Button>
          }
        >
          Looking forward to the final interview.
        </TimelineComment>
        <TimelineComment author={{ name: "You", image: null }} meta="">
          <form className="flex flex-col gap-2">
            <Textarea placeholder="Leave a comment" rows={3} />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">Comments are visible to the workspace.</span>
              <PrimaryCtaButton type="button" size="sm">
                Comment
              </PrimaryCtaButton>
            </div>
          </form>
        </TimelineComment>
      </Timeline>
      <MetadataSidebar>
        <MetadataSection title="Role">
          <span className="text-sm">Backend engineer</span>
        </MetadataSection>
        <MetadataSection
          title="Candidate"
          action={
            <Link href="#" className="text-xs text-primary hover:underline">
              Manage
            </Link>
          }
        >
          <MetadataRow label="Status">
            <StatusLabel tone={StatusTone.Green} label="Active" />
          </MetadataRow>
          <MetadataRow label="Source">Search</MetadataRow>
          <MetadataRow label="Added">Sep 1, 2026</MetadataRow>
        </MetadataSection>
        <MetadataSection title="Assessment">
          <MetadataRow label="Status">
            <AssessmentStatusLabel status={AssessmentStatus.Submitted} isOverdue={false} audience={DashboardAudience.Business} />
          </MetadataRow>
          <MetadataRow label="Brief">Backend take-home</MetadataRow>
        </MetadataSection>
        <MetadataSection title="Contact">
          <MetadataRow label="Email">ada@example.com</MetadataRow>
          <MetadataRow label="GitHub">@ada</MetadataRow>
        </MetadataSection>
      </MetadataSidebar>
    </div>
  );
}

/** TerminalLogBox, live, across every kind tone, with a long line and a blinking prompt. */
export function KitTerminalLogSection() {
  return (
    <TerminalLogBox title="Workspace events" isLive headerAside="org-events · northwind" footer="Newer · Older">
      <TerminalLogLine timestamp="10:00:02" kind="GET" kindTone={TerminalLogKindTone.Blue}>
        /api/health 200 in 12ms
      </TerminalLogLine>
      <TerminalLogLine timestamp="10:00:05" kind="RUN" kindTone={TerminalLogKindTone.Green}>
        bun test — 42 passed
      </TerminalLogLine>
      <TerminalLogLine timestamp="10:00:07" kind="WARN" kindTone={TerminalLogKindTone.Yellow}>
        deprecated flag --legacy-peer-deps used
      </TerminalLogLine>
      <TerminalLogLine timestamp="10:00:09" kind="EVENT" kindTone={TerminalLogKindTone.Magenta}>
        workspace.updated emitted
      </TerminalLogLine>
      <TerminalLogLine timestamp="10:00:11" kind="INFO" kindTone={TerminalLogKindTone.Muted}>
        Fetching commit history for octocat/Hello-World across 100 repositories with pagination cursor
        eyJwYWdlIjogM30= and rate limit remaining 4231 of 5000 requests per hour window resetting at 11:00:00
      </TerminalLogLine>
      <TerminalLogLine timestamp="10:00:12" kind="$" kindTone={TerminalLogKindTone.Muted}>
        bun run check
        <TerminalCaret isBlinking />
      </TerminalLogLine>
    </TerminalLogBox>
  );
}
