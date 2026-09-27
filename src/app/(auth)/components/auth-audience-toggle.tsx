"use client";

import { User, Users } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import {
  AUTH_AUDIENCE_LABELS,
  AUTH_AUDIENCE_TOGGLE_LABEL,
} from "@/lib/constants/auth-form";
import { AuthAudience } from "@/lib/enums/auth";
import {
  SegmentedControlSelection,
  SegmentedControlSize,
} from "@/lib/enums/segmented-control";
import { SegmentedControl } from "@/shared-components/segmented-control";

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
    <SegmentedControl
      selection={SegmentedControlSelection.Single}
      size={SegmentedControlSize.Lg}
      isFullWidth
      ariaLabel={AUTH_AUDIENCE_TOGGLE_LABEL}
      value={audience}
      onValueChange={onAudienceChange}
      options={Object.values(AuthAudience).map((option) => ({
        value: option,
        label: AUTH_AUDIENCE_LABELS[option],
        icon: AUTH_AUDIENCE_ICONS[option],
      }))}
    />
  );
}
