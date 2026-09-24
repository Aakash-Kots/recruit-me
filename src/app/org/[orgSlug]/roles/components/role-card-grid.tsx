"use client";

import { MagnifyingGlass } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import {
  ROLE_CATEGORY_LABELS,
  ROLE_STATUS_LABELS,
  ROLE_STATUS_TONES,
} from "@/lib/constants/roles";
import { AvatarSize } from "@/lib/enums/avatar";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { RoleStatus } from "@/lib/enums/roles";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildOrgRoleRoute } from "@/lib/helpers/routes/build-org-route";
import type { RoleSummary } from "@/lib/types/roles";
import { Card } from "@/shadcn-components/card";
import { Input } from "@/shadcn-components/input";
import { EmptyState } from "@/shared-components/empty-state";
import { RoleAvatar } from "@/shared-components/role-avatar";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleCardGridProps = {
  orgSlug: string;
  roles: RoleSummary[];
};

type RoleCardProps = {
  orgSlug: string;
  role: RoleSummary;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The whole card is the link, so the name is a heading inside it rather than a
// second, nested link.
function RoleCard({ orgSlug, role }: RoleCardProps) {
  return (
    <Link
      href={buildOrgRoleRoute({ slug: orgSlug, roleId: role.id })}
      className="focus-visible:ring-ring/50 cursor-pointer rounded-xl outline-none focus-visible:ring-[3px]"
    >
      <Card className="hover:border-primary/40 h-full gap-0 py-0 transition-colors">
        <div className="flex flex-1 items-start gap-4 p-4">
          <RoleAvatar category={role.category} size={AvatarSize.Lg} />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h3 className="truncate font-semibold">{role.name}</h3>
            <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
              <span>{ROLE_CATEGORY_LABELS[role.category]}</span>
              <StatusLabel
                tone={ROLE_STATUS_TONES[role.status]}
                label={ROLE_STATUS_LABELS[role.status]}
              />
            </div>
            {role.description === null ? null : (
              <p className="text-muted-foreground line-clamp-2 text-sm text-pretty">
                {role.description}
              </p>
            )}
          </div>
        </div>
        <div className="text-muted-foreground border-t px-4 py-2.5 text-xs">
          {pluralize(role.activeLeadCount, "active lead")} ·{" "}
          {pluralize(role.stageCount, "stage")} · Created{" "}
          {formatCalendarDate(role.createdAt)}
        </div>
      </Card>
    </Link>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Open roles lead and closed ones trail, each keeping the newest-first order
// they were loaded in, so closing one moves it out of the way without a tab.
/** Every role as a card, narrowed by a search over name, description and category. */
export function RoleCardGrid({
  orgSlug,
  roles,
}: RoleCardGridProps) {
  const [query, setQuery] = useState("");

  const normalizedQuery = query.trim().toLowerCase();
  const visible = roles
    .filter((role) =>
      [
        role.name,
        role.description ?? "",
        ROLE_CATEGORY_LABELS[role.category],
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery),
    )
    .toSorted(
      (first, second) =>
        Number(first.status === RoleStatus.Closed) -
        Number(second.status === RoleStatus.Closed),
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="relative max-w-md">
        <MagnifyingGlass
          aria-hidden
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
        />
        <Input
          type="search"
          value={query}
          placeholder="Search roles"
          aria-label="Search roles"
          className="pl-9"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={MagnifyingGlass}
          title="No matching roles"
          description="Nothing matches that search. Try a different name or category."
          placement={EmptyStatePlacement.Standalone}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map((role) => (
            <RoleCard
              key={role.id}
              orgSlug={orgSlug}
              role={role}
            />
          ))}
        </div>
      )}
    </div>
  );
}
