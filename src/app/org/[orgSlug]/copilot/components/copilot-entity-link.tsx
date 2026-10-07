"use client";

import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import type { ExtraProps } from "react-markdown";
import {
  FileText,
  Flag,
  GitCommit,
  GitPullRequest,
  type Icon,
  Quotes,
} from "@phosphor-icons/react";
import { CopilotEntityIcon } from "@/app/org/[orgSlug]/copilot/components/copilot-entity-icon";
import { useCopilotEntityLinks } from "@/hooks/use-copilot-entity-links";
import {
  COPILOT_CITATION_KIND_LABELS,
  COPILOT_CITATION_LINK_SCHEME,
} from "@/lib/constants/copilot";
import { CopilotCitationKind } from "@/lib/enums/copilot";
import { buildCopilotEntityHref } from "@/lib/helpers/copilot/build-copilot-entity-href";
import { parseCopilotEntityCode } from "@/lib/helpers/copilot/parse-copilot-focus-param";
import { toCopilotEntityKey } from "@/lib/helpers/copilot/to-copilot-entity-key";
import type { CopilotCitationTarget } from "@/lib/types/copilot";
import { MarkdownLink } from "@/shared-components/markdown-components";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotAnswerLinkProps = ComponentProps<"a"> & ExtraProps;

type PendingEntityPillProps = {
  children?: ReactNode;
};

type CitationChipProps = {
  target: CopilotCitationTarget;
  orgSlug: string;
  children?: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Streamdown's href for a link whose destination has not finished streaming.
const INCOMPLETE_LINK_HREF = "streamdown:incomplete-link";

const CITATION_ICONS: Readonly<Record<CopilotCitationKind, Icon>> = {
  [CopilotCitationKind.SessionActivity]: Quotes,
  [CopilotCitationKind.Commit]: GitCommit,
  [CopilotCitationKind.PullRequest]: GitPullRequest,
  [CopilotCitationKind.Milestone]: Flag,
  [CopilotCitationKind.CompanyDocument]: FileText,
};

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

// Candidate evidence has no page of its own yet, so only a company passage opens
// anything; it opens beside the thread, as a document is read alongside the answer.
/** A cited piece of evidence as a quiet chip showing the model's description of it. */
function CitationChip({ target, orgSlug, children }: CitationChipProps) {
  const CitationIcon = CITATION_ICONS[target.kind];
  const content = (
    <>
      <CitationIcon className="size-3 shrink-0" />
      <span className="truncate">{children}</span>
    </>
  );
  const chipClassName =
    "inline-flex max-w-56 items-center gap-1 rounded-full bg-muted px-1.5 py-px align-baseline text-xs text-muted-foreground no-underline";

  if (target.kind === CopilotCitationKind.CompanyDocument) {
    return (
      <a
        href={
          target.documentUri ??
          `/org/${orgSlug}/settings/company-context#document-${target.documentId}`
        }
        target="_blank"
        rel="noopener noreferrer"
        className={`${chipClassName} cursor-pointer transition-colors hover:bg-accent hover:text-foreground`}
      >
        {content}
      </a>
    );
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={chipClassName}>{content}</span>
      </TooltipTrigger>
      <TooltipContent>
        {COPILOT_CITATION_KIND_LABELS[target.kind]}
      </TooltipContent>
    </Tooltip>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The copilot writes `[Name](R:<id>)` and `[what it is](cite:<key>)`; the target is
// only a lookup key, so one this thread never saw stays plain text and the href is
// always one of our own routes.
/** An answer's Markdown link: a record as a pill, cited evidence as a chip, anything else as a plain link. */
export function CopilotAnswerLink({ href, children }: CopilotAnswerLinkProps) {
  const { orgSlug, targets, citations } = useCopilotEntityLinks();

  if (href === INCOMPLETE_LINK_HREF) {
    return <PendingEntityPill>{children}</PendingEntityPill>;
  }
  if (href?.startsWith(COPILOT_CITATION_LINK_SCHEME)) {
    const citation = citations.get(
      href.slice(COPILOT_CITATION_LINK_SCHEME.length),
    );
    if (citation === undefined) return <>{children}</>;
    return (
      <CitationChip target={citation} orgSlug={orgSlug}>
        {children}
      </CitationChip>
    );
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
