"use client";

import { useState } from "react";
import { CheckCircle, Circle, UsersThree } from "@phosphor-icons/react";
import { AvatarSize } from "@/lib/enums/avatar";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { GlassmorphicCardVariant } from "@/lib/enums/glassmorphic-card";
import { ListBoxHeaderVariant, ListBoxTabKind } from "@/lib/enums/list-box";
import { StatusTone } from "@/lib/enums/status";
import { Button } from "@/shadcn-components/button";
import { EmptyState } from "@/shared-components/empty-state";
import {
  GlassmorphicCard,
  GlassmorphicCardGrid,
} from "@/shared-components/glassmorphic-card";
import {
  ListBox,
  ListBoxFooter,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
  ListBoxTabs,
} from "@/shared-components/list-box";
import { MetricTile } from "@/shared-components/metric-tile";
import { MetricTileGrid } from "@/shared-components/metric-tile-grid";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { SkeletonRows } from "@/shared-components/skeleton-rows";
import { StatusLabel } from "@/shared-components/status-label";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Which client-side tab the button-tabs ListBox example is showing. */
enum KitRoleCandidatesTabView {
  Active = "active",
  Closed = "closed",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type KitRoleCandidateRowFixture = {
  name: string;
  role: string;
  meta: string;
  tone: StatusTone;
  label: string;
};

type KitRoleCandidateListRowsProps = {
  rows: readonly KitRoleCandidateRowFixture[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const KIT_ROLE_CANDIDATE_ROWS: readonly KitRoleCandidateRowFixture[] = [
  {
    name: "Ada Lovelace",
    role: "Senior Backend",
    meta: "Applied 3 days ago",
    tone: StatusTone.Green,
    label: "Active",
  },
  {
    name: "Alan Turing",
    role: "ML Engineer",
    meta: "Declined offer",
    tone: StatusTone.Red,
    label: "Rejected",
  },
  {
    name: "Katherine Johnson",
    role: "Platform Engineer",
    meta: "Withdrew application",
    tone: StatusTone.Gray,
    label: "Withdrawn",
  },
  {
    name: "Margaret Hamilton",
    role: "Staff Engineer",
    meta: "Extended an offer",
    tone: StatusTone.Purple,
    label: "Hired",
  },
  {
    name: "Radia Perlman",
    role: "Frontend Engineer",
    meta: "New candidate",
    tone: StatusTone.Green,
    label: "Active",
  },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function KitRoleCandidateListRows({ rows }: KitRoleCandidateListRowsProps) {
  return (
    <ListBoxRows>
      {rows.map((row) => (
        <ListBoxRow key={row.name} isInteractive>
          <UserAvatar name={row.name} image={null} size={AvatarSize.Md} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{row.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {row.role} · {row.meta}
            </p>
          </div>
          <StatusLabel tone={row.tone} label={row.label} />
        </ListBoxRow>
      ))}
    </ListBoxRows>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** ListBox with a title header, link tabs, and client-state button tabs. */
export function KitListBoxSection() {
  const [tabView, setTabView] = useState<KitRoleCandidatesTabView>(
    KitRoleCandidatesTabView.Active,
  );

  return (
    <div className="flex flex-col gap-6">
      <ListBox>
        <ListBoxHeader
          variant={ListBoxHeaderVariant.Title}
          title="Candidates"
          count={14}
          actions={
            <Button variant="outline" size="sm">
              New candidate
            </Button>
          }
        />
        <KitRoleCandidateListRows rows={KIT_ROLE_CANDIDATE_ROWS} />
        <ListBoxFooter>Showing 5 of 14</ListBoxFooter>
      </ListBox>

      <ListBox>
        <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
          <ListBoxTabs
            items={[
              {
                kind: ListBoxTabKind.Link,
                label: "Open",
                count: 9,
                href: "?state=open",
                isActive: true,
                icon: Circle,
              },
              {
                kind: ListBoxTabKind.Link,
                label: "Closed",
                count: 5,
                href: "?state=closed",
                isActive: false,
                icon: CheckCircle,
              },
            ]}
          />
        </ListBoxHeader>
        <KitRoleCandidateListRows rows={KIT_ROLE_CANDIDATE_ROWS.slice(0, 2)} />
      </ListBox>

      <ListBox>
        <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
          <ListBoxTabs
            items={[
              {
                kind: ListBoxTabKind.Button,
                label: "Active",
                count: 3,
                onSelect: () => setTabView(KitRoleCandidatesTabView.Active),
                isActive: tabView === KitRoleCandidatesTabView.Active,
                icon: Circle,
              },
              {
                kind: ListBoxTabKind.Button,
                label: "Closed",
                count: 2,
                onSelect: () => setTabView(KitRoleCandidatesTabView.Closed),
                isActive: tabView === KitRoleCandidatesTabView.Closed,
                icon: CheckCircle,
              },
            ]}
          />
        </ListBoxHeader>
        <KitRoleCandidateListRows
          rows={
            tabView === KitRoleCandidatesTabView.Active
              ? KIT_ROLE_CANDIDATE_ROWS.slice(0, 3)
              : KIT_ROLE_CANDIDATE_ROWS.slice(3)
          }
        />
      </ListBox>
    </div>
  );
}

/** EmptyState sitting inside a ListBox, and standing alone with its own border. */
export function KitEmptyStateSection() {
  return (
    <div className="flex flex-col gap-4">
      <ListBox>
        <EmptyState
          icon={UsersThree}
          title="No candidates yet"
          description="Shortlist a candidate from search to add them to a role."
          action={
            <PrimaryCtaButton size="sm">Search candidates</PrimaryCtaButton>
          }
          placement={EmptyStatePlacement.InBox}
        />
      </ListBox>
      <EmptyState
        icon={UsersThree}
        title="No candidates yet"
        description="Shortlist a candidate from search to add them to a role."
        action={
          <PrimaryCtaButton size="sm">Search candidates</PrimaryCtaButton>
        }
        placement={EmptyStatePlacement.Standalone}
      />
    </div>
  );
}

/** SkeletonRows with and without an avatar. */
export function KitSkeletonRowsSection() {
  return (
    <div className="flex flex-col gap-4">
      <SkeletonRows rowCount={3} hasAvatar hasTrailingLabel hasHeader />
      <SkeletonRows
        rowCount={3}
        hasAvatar={false}
        hasTrailingLabel={false}
        hasHeader={false}
      />
    </div>
  );
}

/** MetricTileGrid inside a ListBox at 3 columns, with a null metric, and again at 4 columns. */
export function KitMetricTileGridSection() {
  return (
    <div className="flex flex-col gap-4">
      <ListBox>
        <MetricTileGrid columns={3}>
          <MetricTile label="Pull requests" value="6" detail="4 merged" />
          <MetricTile label="Commits" value="42" detail={null} />
          <MetricTile label="Lines changed" value="1,204" detail="+842 −362" />
          <MetricTile label="CI runs" value="12" detail="11 passing" />
          <MetricTile label="Review comments" value="—" detail={null} />
          <MetricTile label="Time in workbench" value="3h 12m" detail={null} />
        </MetricTileGrid>
      </ListBox>
      <ListBox>
        <MetricTileGrid columns={4}>
          <MetricTile label="Pull requests" value="6" detail={null} />
          <MetricTile label="Commits" value="42" detail={null} />
          <MetricTile label="CI runs" value="12" detail={null} />
          <MetricTile label="Score" value="—" detail={null} />
        </MetricTileGrid>
      </ListBox>
    </div>
  );
}

/** GlassmorphicCards as a 4-up metric grid with a toned value, and as 2-up custom habit cards. */
export function KitGlassmorphicCardSection() {
  return (
    <div className="flex flex-col gap-4">
      <GlassmorphicCardGrid columns={4}>
        <GlassmorphicCard
          variant={GlassmorphicCardVariant.Metric}
          label="Delivery"
          value="Due in 6 days"
          detail="Take-home"
        />
        <GlassmorphicCard
          variant={GlassmorphicCardVariant.Metric}
          label="Effort"
          value="3h 12m"
          detail="of ~4h budgeted"
        />
        <GlassmorphicCard
          variant={GlassmorphicCardVariant.Metric}
          label="Prompts"
          value="14"
          detail="median gap 1m 40s"
        />
        <GlassmorphicCard
          variant={GlassmorphicCardVariant.Metric}
          label="Capture"
          value="62%"
          detail="of commits · capture settings changed"
          tone={StatusTone.Amber}
        />
      </GlassmorphicCardGrid>
      <GlassmorphicCardGrid columns={2}>
        <GlassmorphicCard variant={GlassmorphicCardVariant.Custom}>
          <div className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs">Steering</h3>
            <ul className="flex flex-col gap-1 text-sm tabular-nums">
              <li>4 prompts</li>
              <li>31.4 s median gap</li>
              <li>0 interrupts</li>
            </ul>
          </div>
        </GlassmorphicCard>
        <GlassmorphicCard variant={GlassmorphicCardVariant.Custom}>
          <div className="flex flex-col gap-2">
            <h3 className="text-muted-foreground text-xs">Delegating</h3>
            <ul className="flex flex-col gap-1 text-sm tabular-nums">
              <li>3 agent turns</li>
              <li>6 tool calls</li>
              <li>0 failed turns</li>
            </ul>
          </div>
        </GlassmorphicCard>
      </GlassmorphicCardGrid>
    </div>
  );
}
