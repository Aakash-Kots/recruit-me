"use client";

import { useState } from "react";
import { CheckCircle, Info, WarningCircle, XCircle } from "@phosphor-icons/react";
import { StatusTone } from "@/lib/enums/status";
import { Button } from "@/shadcn-components/button";
import { AlertBanner } from "@/shared-components/alert-banner";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** AlertBanner in each tone, one with an action, and one dismissible with a reset control. */
export function KitAlertBannerSection() {
  const [isDismissibleVisible, setIsDismissibleVisible] = useState(true);

  return (
    <div className="flex flex-col gap-3">
      <AlertBanner
        tone={StatusTone.Amber}
        icon={WarningCircle}
        action={
          <Button size="sm" variant="outline">
            Extend deadline
          </Button>
        }
      >
        This assessment is due in 2 hours.
      </AlertBanner>
      <AlertBanner tone={StatusTone.Red} icon={XCircle}>
        The last GitHub sync failed. Reconnect the workspace to try again.
      </AlertBanner>
      <AlertBanner tone={StatusTone.Green} icon={CheckCircle}>
        The workspace is connected to GitHub.
      </AlertBanner>
      <AlertBanner tone={StatusTone.Gray} icon={Info}>
        Invitations expire after 14 days.
      </AlertBanner>
      {isDismissibleVisible ? (
        <AlertBanner tone={StatusTone.Amber} icon={WarningCircle} onDismiss={() => setIsDismissibleVisible(false)}>
          This banner can be dismissed.
        </AlertBanner>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setIsDismissibleVisible(true)}>
          Reset
        </Button>
      )}
    </div>
  );
}
