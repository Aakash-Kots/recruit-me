import { LANDING_NAV_LINKS } from "@/lib/constants/landing";
import { AppRoute } from "@/lib/enums/routes";
import { buildAppUrl } from "@/lib/helpers/routes/build-app-url";
import { BrandMark } from "@/shared-components/brand-mark";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Closing footer with the wordmark, section anchors, and a sign-in link. */
export function LandingFooter() {
  return (
    <footer className="border-border border-t px-6 py-10">
      <div className="text-muted-foreground mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 text-sm md:flex-row">
        <div className="flex items-center gap-4">
          <BrandMark hasWordmark />
          <span className="hidden sm:inline">Hire on evidence.</span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
          {LANDING_NAV_LINKS.map(({ sectionId, label }) => (
            <a
              key={sectionId}
              href={`#${sectionId}`}
              className="hover:text-foreground cursor-pointer transition-colors"
            >
              {label}
            </a>
          ))}
        </div>

        <a
          href={buildAppUrl(AppRoute.Login)}
          className="hover:text-foreground cursor-pointer transition-colors"
        >
          Sign in
        </a>
      </div>
    </footer>
  );
}
