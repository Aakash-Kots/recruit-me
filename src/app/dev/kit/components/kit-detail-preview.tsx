import { PaperPlaneTilt, Prohibit } from "@phosphor-icons/react/ssr";
import { AvatarSize } from "@/lib/enums/avatar";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { StatusTone } from "@/lib/enums/status";
import { TerminalLogKindTone } from "@/lib/enums/terminal-log";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";
import { BreadcrumbTrail } from "@/shared-components/breadcrumb-trail";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { PageHeader } from "@/shared-components/page-header";
import { TerminalCaret } from "@/shared-components/terminal-caret";
import {
  TerminalLogBox,
  TerminalLogLine,
} from "@/shared-components/terminal-log-box";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const KIT_AVATAR_IMAGE_URL = "https://avatars.githubusercontent.com/u/9919?v=4";

const BREADCRUMB_ONE_ITEM: BreadcrumbItem[] = [
  { label: "Assessments", href: null },
];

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

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** PageHeader with a leading avatar, a status dot, a meta sentence, a description, and two icon actions. */
export function KitPageHeaderSection() {
  return (
    <PageHeader
      title="Ada Lovelace"
      leading={
        <UserAvatar
          name="Ada Lovelace"
          image={KIT_AVATAR_IMAGE_URL}
          size={AvatarSize.Lg}
        />
      }
      status={{ tone: StatusTone.Green, label: "Active" }}
      meta="Senior Backend · Sourced from search · Added Sep 1, 2026"
      description="Built the payments ledger at a Series B fintech and led its migration off a monolith; strongest on Postgres and queue-backed services."
      actions={
        <>
          <GlassIconButton
            variant={GlassIconButtonVariant.Secondary}
            label="Reject"
          >
            <Prohibit aria-hidden />
          </GlassIconButton>
          <GlassIconButton
            variant={GlassIconButtonVariant.Primary}
            label="Issue assessment"
          >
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

/** TerminalLogBox, live, across every kind tone, with a long line and a blinking prompt. */
export function KitTerminalLogSection() {
  return (
    <TerminalLogBox
      title="Workspace events"
      isLive
      headerAside="org-events · northwind"
      footer="Newer · Older"
    >
      <TerminalLogLine
        timestamp="10:00:02"
        kind="GET"
        kindTone={TerminalLogKindTone.Blue}
      >
        /api/health 200 in 12ms
      </TerminalLogLine>
      <TerminalLogLine
        timestamp="10:00:05"
        kind="RUN"
        kindTone={TerminalLogKindTone.Green}
      >
        bun test — 42 passed
      </TerminalLogLine>
      <TerminalLogLine
        timestamp="10:00:07"
        kind="WARN"
        kindTone={TerminalLogKindTone.Yellow}
      >
        deprecated flag --legacy-peer-deps used
      </TerminalLogLine>
      <TerminalLogLine
        timestamp="10:00:09"
        kind="EVENT"
        kindTone={TerminalLogKindTone.Magenta}
      >
        workspace.updated emitted
      </TerminalLogLine>
      <TerminalLogLine
        timestamp="10:00:11"
        kind="INFO"
        kindTone={TerminalLogKindTone.Muted}
      >
        Fetching commit history for octocat/Hello-World across 100 repositories
        with pagination cursor eyJwYWdlIjogM30= and rate limit remaining 4231 of
        5000 requests per hour window resetting at 11:00:00
      </TerminalLogLine>
      <TerminalLogLine
        timestamp="10:00:12"
        kind="$"
        kindTone={TerminalLogKindTone.Muted}
      >
        bun run check
        <TerminalCaret isBlinking />
      </TerminalLogLine>
    </TerminalLogBox>
  );
}
