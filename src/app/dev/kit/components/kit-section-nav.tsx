"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/helpers/common/cn";
import type { KitNavGroup, KitNavLink } from "@/lib/types/dev-kit";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type KitSectionNavProps = {
  groups: KitNavGroup[];
};

type KitSectionNavLinkProps = {
  link: KitNavLink;
  isActive: boolean;
  onSelect: (id: string) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A section counts as current once its top crosses into the top 30% of the viewport.
const ACTIVE_SECTION_ROOT_MARGIN = "0px 0px -70% 0px";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** One anchor to a kit section, highlighted while that section is on screen. */
function KitSectionNavLink({
  link,
  isActive,
  onSelect,
}: KitSectionNavLinkProps) {
  return (
    <a
      href={`#${link.id}`}
      aria-current={isActive ? "location" : undefined}
      onClick={() => onSelect(link.id)}
      className={cn(
        "block cursor-pointer truncate rounded-md px-2 py-1 text-sm transition-colors",
        isActive
          ? "bg-muted font-medium text-foreground"
          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
      )}
    >
      {link.title}
    </a>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A sticky side nav over every kit section, tracking which one is in view. */
export function KitSectionNav({ groups }: KitSectionNavProps) {
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    const sections = groups
      .flatMap((group) => group.links)
      .map((link) => document.getElementById(link.id))
      .filter((section) => section !== null);
    const observer = new IntersectionObserver(
      (entries) => {
        const [topmost] = entries
          .filter((entry) => entry.isIntersecting)
          .toSorted(
            (a, b) => a.boundingClientRect.top - b.boundingClientRect.top,
          );
        if (topmost !== undefined) setActiveId(topmost.target.id);
      },
      { rootMargin: ACTIVE_SECTION_ROOT_MARGIN },
    );
    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
  }, [groups]);

  return (
    <nav
      aria-label="Kit sections"
      className="sticky top-8 hidden h-fit max-h-[calc(100vh-4rem)] w-52 shrink-0 flex-col gap-4 overflow-y-auto rounded-xl bg-card p-3 ring-1 ring-border lg:flex"
    >
      {groups.map((group) => (
        <div key={group.title} className="flex flex-col gap-0.5">
          <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">
            {group.title}
          </p>
          {group.links.map((link) => (
            <KitSectionNavLink
              key={link.id}
              link={link}
              isActive={link.id === activeId}
              onSelect={setActiveId}
            />
          ))}
        </div>
      ))}
    </nav>
  );
}
