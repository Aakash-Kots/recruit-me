import Link from "next/link";
import { GithubLogo } from "@phosphor-icons/react/ssr";
import { LANDING_NAV_LINKS } from "@/lib/constants/landing";
import { AppRoute } from "@/lib/enums/routes";
import { Button } from "@/shadcn-components/button";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { ThemeToggle } from "@/shared-components/theme-toggle";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Sticky translucent header with section anchors and the theme switch. */
export function LandingNav() {
  return (
    <header className="border-border/60 bg-background/70 sticky top-0 z-50 border-b backdrop-blur-md">
      <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
        <Link
          href="/"
          className="flex cursor-pointer items-center gap-2 font-mono text-sm font-semibold tracking-tight"
        >
          <GithubLogo weight="fill" className="text-primary size-5" />
          recruit-me
        </Link>

        <div className="hidden items-center gap-1 md:flex">
          {LANDING_NAV_LINKS.map(({ sectionId, label }) => (
            <a
              key={sectionId}
              href={`#${sectionId}`}
              className="text-muted-foreground hover:text-foreground cursor-pointer rounded-md px-3 py-1.5 text-sm transition-colors"
            >
              {label}
            </a>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Button size="sm" variant="ghost" asChild>
            <Link href={AppRoute.Login}>Sign in</Link>
          </Button>
          <PrimaryCtaButton size="sm" asChild>
            <Link href={AppRoute.Signup}>Build my profile</Link>
          </PrimaryCtaButton>
        </div>
      </nav>
    </header>
  );
}
