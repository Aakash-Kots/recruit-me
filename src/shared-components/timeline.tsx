import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { AvatarSize } from "@/lib/enums/avatar";
import { StatusTone } from "@/lib/enums/status";
import { cn } from "@/lib/helpers/common/cn";
import { LocalDateTime } from "@/shared-components/local-date-time";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TimelineProps = {
  children: ReactNode;
};

type TimelineItemProps = {
  marker: ReactNode;
  children: ReactNode;
};

type TimelineEventProps = {
  icon: Icon;
  tone: StatusTone;
  children: ReactNode;
  occurredAt: Date;
};

/** The person shown as the author of a timeline comment. */
type TimelineCommentAuthor = {
  name: string;
  image: string | null;
};

type TimelineCommentProps = {
  author: TimelineCommentAuthor;
  meta: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TIMELINE_EVENT_TONE_CLASSES: Record<StatusTone, string> = {
  [StatusTone.Gray]: "bg-muted text-muted-foreground",
  [StatusTone.Green]: "bg-status-green-muted text-status-green",
  [StatusTone.Amber]: "bg-status-amber-muted text-status-amber",
  [StatusTone.Purple]: "bg-status-purple-muted text-status-purple",
  [StatusTone.Red]: "bg-status-red-muted text-status-red",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A vertical timeline rail that groups events and comments in order. */
export function Timeline({ children }: TimelineProps) {
  return (
    <ol className="relative flex flex-col before:absolute before:inset-y-4 before:left-4 before:w-0.5 before:-translate-x-1/2 before:bg-border">
      {children}
    </ol>
  );
}

/** One timeline row: a marker column beside free-form content, the base every other timeline row builds on. */
export function TimelineItem({ marker, children }: TimelineItemProps) {
  return (
    <li className="relative flex gap-3 py-2">
      <div className="relative z-10 flex w-8 shrink-0 justify-center">{marker}</div>
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );
}

/** A single-line timeline row for a status change or system event, tinted by tone. */
export function TimelineEvent({ icon: IconComponent, tone, children, occurredAt }: TimelineEventProps) {
  return (
    <TimelineItem
      marker={
        <div
          className={cn(
            "flex size-8 items-center justify-center rounded-full ring-3 ring-background",
            TIMELINE_EVENT_TONE_CLASSES[tone],
          )}
        >
          <IconComponent className="size-4" aria-hidden />
        </div>
      }
    >
      <div className="flex min-h-8 flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
        {children}
        <span>·</span>
        <LocalDateTime value={occurredAt} />
      </div>
    </TimelineItem>
  );
}

/** A comment row on the timeline, rendered as a bordered card with an author header. */
export function TimelineComment({ author, meta, children, actions }: TimelineCommentProps) {
  return (
    <TimelineItem
      marker={
        <div className="rounded-full ring-3 ring-background">
          <UserAvatar name={author.name} image={author.image} size={AvatarSize.Md} />
        </div>
      }
    >
      <div className="overflow-hidden rounded-md border border-border">
        <div className="flex items-center gap-2 border-b bg-muted/50 px-3.5 py-2 text-sm dark:bg-card">
          <span className="font-semibold">{author.name}</span>
          <span className="text-muted-foreground">{meta}</span>
          {actions === undefined ? null : <div className="ml-auto">{actions}</div>}
        </div>
        <div className="px-3.5 py-3 text-sm">{children}</div>
      </div>
    </TimelineItem>
  );
}
