import { GithubLogo } from "@phosphor-icons/react/ssr";
import { LANDING_NAV_LINKS } from "@/lib/constants/landing";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Closing footer with the wordmark and section anchors. */
export function LandingFooter() {
  return (
    <footer className="border-border border-t px-6 py-10">
      <div className="text-muted-foreground mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 text-sm sm:flex-row">
        <span className="text-foreground flex items-center gap-2 font-mono font-semibold">
          <GithubLogo weight="fill" className="text-primary size-4" />
          recruit-me
        </span>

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

        <span>Hire on evidence.</span>
      </div>
    </footer>
  );
}
