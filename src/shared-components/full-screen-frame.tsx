"use client";

import { ArrowLeft } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent, ReactNode } from "react";
import type { AppRoute } from "@/lib/enums/routes";
import { cn } from "@/lib/helpers/common/cn";
import { Button } from "@/shadcn-components/button";
import { ThemeToggle } from "@/shared-components/theme-toggle";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FullScreenBackLink = {
  href: AppRoute;
  /** The back arrow's accessible name and hover title. */
  label: string;
};

type FullScreenFrameProps = {
  /** The top bar's way out, since the sidebar is gone; null for a page whose own action is the way out. */
  back: FullScreenBackLink | null;
  /** Widens or narrows the centred column, which defaults to prose width. */
  columnClassName?: string;
  /** A toolbar between the back arrow and the theme toggle; its presence pins the header, fading content that scrolls under it. */
  headerContent?: ReactNode;
  children: ReactNode;
};

// The slice of the browser Navigation API read here; TypeScript's DOM lib has no types for it yet.
type NavigationHistoryEntry = {
  index: number;
  url: string | null;
};

type NavigationHistory = {
  currentEntry: NavigationHistoryEntry | null;
  entries: () => NavigationHistoryEntry[];
};

type WindowWithNavigation = Window & {
  navigation?: NavigationHistory;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The pathname of the history entry before this one, or null when there is none or the browser cannot say. */
function readPreviousEntryPathname(): string | null {
  const { navigation } = window as WindowWithNavigation;
  const index = navigation?.currentEntry?.index;
  if (navigation === undefined || index === undefined || index < 1) return null;
  const url = navigation.entries()[index - 1]?.url;
  return url === undefined || url === null ? null : new URL(url).pathname;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The markers are read by AppShell through `:has()`, so the sidebar is hidden
// from the first paint rather than after hydration.
/** Takes a shell page full screen: no sidebar or header, just a back arrow, the theme toggle, and a centred column. */
export function FullScreenFrame({
  back,
  columnClassName,
  headerContent,
  children,
}: FullScreenFrameProps) {
  const router = useRouter();

  // Stepping back restores the page from the router's back/forward cache
  // instantly, where a push re-renders it on the server. Only when that page is
  // the one just left, though: arriving from an email, back would leave the app.
  function handleBack(event: MouseEvent<HTMLAnchorElement>) {
    if (back === null) return;
    const isPlainClick =
      event.button === 0 &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.shiftKey &&
      !event.altKey;
    if (!isPlainClick || readPreviousEntryPathname() !== back.href) return;
    event.preventDefault();
    router.back();
  }

  return (
    <div
      data-shell-sidebar="hidden"
      data-shell-header="hidden"
      data-layout="full-bleed"
      className="bg-background flex min-h-svh flex-col"
    >
      <header
        className={cn(
          "flex h-17 shrink-0 items-center justify-between gap-4 px-6",
          headerContent !== undefined &&
            "bg-background after:from-background sticky top-0 z-20 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-8 after:bg-linear-to-b after:to-transparent",
        )}
      >
        {back === null ? (
          <span aria-hidden />
        ) : (
          <Button asChild variant="ghost" size="icon" className="cursor-pointer">
            <Link href={back.href} aria-label={back.label} title={back.label} onClick={handleBack}>
              <ArrowLeft aria-hidden />
            </Link>
          </Button>
        )}
        {headerContent === undefined ? null : (
          <div className="flex min-w-0 flex-1 items-center">{headerContent}</div>
        )}
        <ThemeToggle />
      </header>
      {/* A pinned header's fade hangs below it, so the column starts past the fade
          and only content scrolled under it ever dims. */}
      <div
        className={cn(
          "flex flex-1 justify-center px-6 pb-16",
          headerContent !== undefined && "pt-8",
        )}
      >
        <div className={cn("flex w-full max-w-3xl flex-col gap-6", columnClassName)}>
          {children}
        </div>
      </div>
    </div>
  );
}
