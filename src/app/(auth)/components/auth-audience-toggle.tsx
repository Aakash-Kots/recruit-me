"use client";

import { User, Users } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import {
  AUTH_AUDIENCE_LABELS,
  AUTH_AUDIENCE_TOGGLE_LABEL,
} from "@/lib/constants/auth-form";
import { AuthAudience } from "@/lib/enums/auth";
import { resolveAuthAudience } from "@/lib/helpers/auth/resolve-auth-audience";
import { ToggleGroup, ToggleGroupItem } from "@/shadcn-components/toggle-group";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthAudienceToggleProps = {
  audience: AuthAudience;
  onAudienceChange: (audience: AuthAudience) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const AUTH_AUDIENCE_ICONS: Record<AuthAudience, Icon> = {
  [AuthAudience.Candidate]: User,
  [AuthAudience.Company]: Users,
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The two-way "looking for work / hiring" choice at the top of sign-up. */
export function AuthAudienceToggle({
  audience,
  onAudienceChange,
}: AuthAudienceToggleProps) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      aria-label={AUTH_AUDIENCE_TOGGLE_LABEL}
      value={audience}
      // Radix reports "" when the pressed item is pressed again; one side is
      // always chosen, so that clears nothing.
      onValueChange={(value) => {
        const nextAudience = resolveAuthAudience(value);
        if (nextAudience !== null) onAudienceChange(nextAudience);
      }}
      className="bg-background grid w-full grid-cols-2"
    >
      {Object.values(AuthAudience).map((option) => {
        const AudienceIcon = AUTH_AUDIENCE_ICONS[option];
        return (
          <ToggleGroupItem
            key={option}
            value={option}
            className="text-muted-foreground hover:text-foreground data-[state=on]:bg-accent data-[state=on]:text-accent-foreground h-10 w-full cursor-pointer gap-2 text-[13.5px] data-[state=on]:shadow-[inset_0_-2px_0_var(--primary)]"
          >
            <AudienceIcon aria-hidden />
            {AUTH_AUDIENCE_LABELS[option]}
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}
