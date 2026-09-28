import { SIGNUP_PREVIEW_COPY } from "@/lib/constants/auth-form";
import { ExampleProfileCard } from "@/shared-components/example-profile-card";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rendered on the server and shown by CSS: the form marks its root only while
// signing up, so the pane needs no state shared across the frame.
/** Sign-up's side pane: what the profile every account gets turns into. */
export function SignupPreviewPane() {
  return (
    <section className="hidden max-w-110 flex-col gap-4 group-has-[[data-signing-up]]/entry:flex">
      <p className="text-muted-foreground font-mono text-[11.5px] font-medium tracking-wider uppercase">
        {SIGNUP_PREVIEW_COPY.eyebrow}
      </p>
      <h2 className="text-lg font-semibold tracking-tight text-balance">
        {SIGNUP_PREVIEW_COPY.heading}
      </h2>
      <p className="text-muted-foreground text-[13.5px]">
        {SIGNUP_PREVIEW_COPY.body}
      </p>
      <ExampleProfileCard />
      <p className="text-muted-foreground text-xs">
        {SIGNUP_PREVIEW_COPY.footnote}
      </p>
    </section>
  );
}
