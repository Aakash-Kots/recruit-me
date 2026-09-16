import { isNavItemActive } from "@/lib/helpers/app-shell/is-nav-item-active";
import type { ResolveBreadcrumbTrailInput } from "@/lib/types/app-shell";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Without page-supplied crumbs the trail is the root plus the nav section the
// pathname falls under, which is a link unless the reader is on its own page.
/** The shell header's breadcrumb trail for the current pathname. */
export function resolveBreadcrumbTrail({
  pathname,
  navGroups,
  root,
  pageTrail,
}: ResolveBreadcrumbTrailInput): BreadcrumbItem[] {
  const rootItems = root === null ? [] : [root];
  if (pageTrail !== null) return [...rootItems, ...pageTrail];

  const activeItem = navGroups
    .flatMap((group) => group.items)
    .find((item) => isNavItemActive(pathname, item));
  if (activeItem === undefined) return rootItems;

  return [
    ...rootItems,
    {
      label: activeItem.label,
      href: pathname === activeItem.href ? null : activeItem.href,
    },
  ];
}
