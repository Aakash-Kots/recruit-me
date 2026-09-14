import {
  SIGNUP_NEXT_STEPS,
  SIGNUP_NEXT_STEPS_LABEL,
} from "@/lib/constants/auth-form";
import type { AuthAudience } from "@/lib/enums/auth";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SignupNextStepsProps = {
  audience: AuthAudience;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The numbered steps after sign-up for the chosen side, the account being the current one. */
export function SignupNextSteps({ audience }: SignupNextStepsProps) {
  return (
    <ol
      aria-label={SIGNUP_NEXT_STEPS_LABEL}
      className="text-muted-foreground flex flex-wrap items-center justify-center gap-x-2 gap-y-1.5 text-[12.5px]"
    >
      {SIGNUP_NEXT_STEPS[audience].map((step, index) => (
        <li
          key={step}
          aria-current={index === 0 ? "step" : undefined}
          className="flex items-center gap-2"
        >
          {index === 0 ? null : (
            <span aria-hidden className="bg-border h-px w-5" />
          )}
          <span
            aria-hidden
            className={cn(
              "grid size-4.5 place-items-center rounded-full border font-mono text-[10.5px] font-semibold",
              index === 0
                ? "bg-primary border-primary text-primary-foreground"
                : "border-border",
            )}
          >
            {index + 1}
          </span>
          {step}
        </li>
      ))}
    </ol>
  );
}
