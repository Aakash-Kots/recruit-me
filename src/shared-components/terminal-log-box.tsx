import type { ReactNode } from "react";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { TerminalLogKindTone } from "@/lib/enums/terminal-log";
import { ListBox, ListBoxFooter, ListBoxHeader } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TerminalLogBoxProps = {
  title: string;
  isLive?: boolean;
  headerAside?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
};

type TerminalLogLineProps = {
  timestamp: ReactNode;
  kind: string;
  kindTone: TerminalLogKindTone;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TERMINAL_LOG_KIND_TONE_CLASSES: Record<TerminalLogKindTone, string> = {
  [TerminalLogKindTone.Green]: "text-terminal-ansi-green",
  [TerminalLogKindTone.Blue]: "text-terminal-ansi-blue",
  [TerminalLogKindTone.Yellow]: "text-terminal-ansi-yellow",
  [TerminalLogKindTone.Magenta]: "text-terminal-ansi-magenta",
  [TerminalLogKindTone.Muted]: "text-muted-foreground",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A ListBox styled as a terminal: a title row, a scrolling log body, and an optional footer. */
export function TerminalLogBox({ title, isLive, headerAside, footer, children }: TerminalLogBoxProps) {
  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
        <div className="flex items-center gap-2">
          {isLive === true ? (
            <>
              <span aria-hidden className="bg-primary ring-accent size-1.75 rounded-full ring-3" />
              <span className="sr-only">Live</span>
            </>
          ) : null}
          <span className="text-sm font-semibold">{title}</span>
        </div>
        {headerAside === undefined ? null : (
          <span className="text-muted-foreground ml-auto text-xs">{headerAside}</span>
        )}
      </ListBoxHeader>
      <div className="bg-muted/50 overflow-x-auto">
        <ol className="min-w-max px-4 pt-3 pb-3.5 font-mono text-xs leading-7 whitespace-pre">
          {children}
        </ol>
      </div>
      {footer === undefined ? null : <ListBoxFooter>{footer}</ListBoxFooter>}
    </ListBox>
  );
}

/** One line in a TerminalLogBox: a timestamp, a tone-coloured kind label, and content. */
export function TerminalLogLine({ timestamp, kind, kindTone, children }: TerminalLogLineProps) {
  return (
    <li className="flex gap-3">
      <span className="text-muted-foreground">{timestamp}</span>
      <span className={TERMINAL_LOG_KIND_TONE_CLASSES[kindTone]}>{kind}</span>
      <span className="text-foreground">{children}</span>
    </li>
  );
}
