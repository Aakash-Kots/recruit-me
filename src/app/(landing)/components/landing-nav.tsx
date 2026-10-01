import Link from "next/link";
import { LANDING_NAV_LINKS } from "@/lib/constants/landing";
import { AppRoute } from "@/lib/enums/routes";
import { buildAppUrl } from "@/lib/helpers/routes/build-app-url";
import { Button } from "@/shadcn-components/button";
import { BrandMark } from "@/shared-components/brand-mark";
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
        <Link href={AppRoute.Landing} className="cursor-pointer">
          <BrandMark hasWordmark />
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
            <a href={buildAppUrl(AppRoute.Login)}>Sign in</a>
          </Button>
          <PrimaryCtaButton size="sm" asChild>
            <a href={buildAppUrl(AppRoute.Signup)}>Start hiring</a>
          </PrimaryCtaButton>
        </div>
      </nav>
    </header>
  );
}
