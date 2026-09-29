"use client";

import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import type { ExtraProps } from "react-markdown";
import { CopilotEntityIcon } from "@/app/org/[orgSlug]/copilot/components/copilot-entity-icon";
import { useCopilotEntityLinks } from "@/hooks/use-copilot-entity-links";
import { buildCopilotEntityHref } from "@/lib/helpers/copilot/build-copilot-entity-href";
import { parseCopilotEntityCode } from "@/lib/helpers/copilot/parse-copilot-focus-param";
import { toCopilotEntityKey } from "@/lib/helpers/copilot/to-copilot-entity-key";
import { MarkdownLink } from "@/shared-components/markdown-components";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotAnswerLinkProps = ComponentProps<"a"> & ExtraProps;

type PendingEntityPillProps = {
  children?: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Streamdown's href for a link whose destination has not finished streaming.
const INCOMPLETE_LINK_HREF = "streamdown:incomplete-link";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Shaped like the finished pill, icon slot included, so the link settling in only
// fills the icon rather than reflowing the line.
/** A link still streaming, shown as an inert pill around its text so far. */
function PendingEntityPill({ children }: PendingEntityPillProps) {
  return (
    <span className="inline-flex max-w-64 items-center gap-1 rounded-full border border-border bg-muted px-2 py-px align-baseline text-xs text-foreground">
      <span className="size-3.5 shrink-0" />
      <span className="truncate">{children}</span>
    </span>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The copilot writes `[Name](R:<id>)`; the code is only a lookup key, so an id this
// thread never saw stays plain text and the href is always one of our own routes.
/** An answer's Markdown link: a workspace record as a pill, anything else as a plain link. */
export function CopilotAnswerLink({ href, children }: CopilotAnswerLinkProps) {
  const { orgSlug, targets } = useCopilotEntityLinks();

  if (href === INCOMPLETE_LINK_HREF) {
    return <PendingEntityPill>{children}</PendingEntityPill>;
  }
  const ref = href === undefined ? null : parseCopilotEntityCode(href);
  if (ref === null) return <MarkdownLink href={href}>{children}</MarkdownLink>;
  const target = targets.get(toCopilotEntityKey(ref));
  if (target === undefined) return <>{children}</>;

  return (
    <Link
      href={buildCopilotEntityHref({ orgSlug, target })}
      className="inline-flex max-w-64 cursor-pointer items-center gap-1 rounded-full border border-border bg-muted px-2 py-px align-baseline text-xs text-foreground no-underline transition-colors hover:bg-accent"
    >
      <CopilotEntityIcon
        kind={target.kind}
        className="size-3.5 shrink-0 text-muted-foreground"
      />
      <span className="truncate">{children}</span>
    </Link>
  );
}
