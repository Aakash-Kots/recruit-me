import type { ReactNode } from "react";
import { SIGNUP_PREVIEW_COPY } from "@/lib/constants/auth-form";
import { AuthAudience } from "@/lib/enums/auth";
import { cn } from "@/lib/helpers/common/cn";
import { ExampleProfileCard } from "@/shared-components/example-profile-card";
import { ExampleSearchCard } from "@/shared-components/example-search-card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SignupPreviewVariantProps = {
  audience: AuthAudience;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Written out whole so Tailwind sees each class. The form marks the chosen
// audience on its root only while signing up, so no variant shows otherwise.
const PREVIEW_VARIANT_VISIBLE_CLASSES: Record<AuthAudience, string> = {
  [AuthAudience.Candidate]: "group-has-[[data-audience=candidate]]/entry:flex",
  [AuthAudience.Company]: "group-has-[[data-audience=company]]/entry:flex",
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** One audience's copy and example card, shown only while that audience is chosen. */
function SignupPreviewVariant({
  audience,
  children,
}: SignupPreviewVariantProps) {
  const copy = SIGNUP_PREVIEW_COPY[audience];

  return (
    <section
      className={cn(
        "hidden max-w-110 flex-col gap-4",
        PREVIEW_VARIANT_VISIBLE_CLASSES[audience],
      )}
    >
      <p className="text-muted-foreground font-mono text-[11.5px] font-medium tracking-wider uppercase">
        {copy.eyebrow}
      </p>
      <h2 className="text-lg font-semibold tracking-tight text-balance">
        {copy.heading}
      </h2>
      <p className="text-muted-foreground text-[13.5px]">{copy.body}</p>
      {children}
      <p className="text-muted-foreground text-xs">{copy.footnote}</p>
    </section>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Both variants render on the server and CSS picks one, so the choice needs no
// state shared across the frame.
/** Sign-up's side pane: what a profile or a workspace turns into, for the chosen side. */
export function SignupPreviewPane() {
  return (
    <>
      <SignupPreviewVariant audience={AuthAudience.Candidate}>
        <ExampleProfileCard />
      </SignupPreviewVariant>
      <SignupPreviewVariant audience={AuthAudience.Company}>
        <ExampleSearchCard />
      </SignupPreviewVariant>
    </>
  );
}
