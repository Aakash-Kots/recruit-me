import type { Icon } from "@phosphor-icons/react";
import { X } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";
import { StatusTone } from "@/lib/enums/status";
import { cn } from "@/lib/helpers/common/cn";
import type { AlertBannerTone } from "@/lib/types/status";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AlertBannerProps = {
  tone: AlertBannerTone;
  icon: Icon;
  children: ReactNode;
  action?: ReactNode;
  onDismiss?: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ALERT_BANNER_TONE_CLASSES: Record<AlertBannerTone, string> = {
  [StatusTone.Amber]: "border-status-amber/40 bg-status-amber-muted",
  [StatusTone.Red]: "border-status-red/40 bg-status-red-muted",
  [StatusTone.Green]: "border-status-green/40 bg-status-green-muted",
  [StatusTone.Gray]: "border-border bg-muted/50",
};

// Set on the Alert's `[&>svg]` variant rather than on the icon: the primitive's
// own `[&>svg]:text-current` outranks a plain class on the icon itself.
const ALERT_BANNER_TONE_ICON_CLASSES: Record<AlertBannerTone, string> = {
  [StatusTone.Amber]: "[&>svg]:text-status-amber",
  [StatusTone.Red]: "[&>svg]:text-status-red",
  [StatusTone.Green]: "[&>svg]:text-status-green",
  [StatusTone.Gray]: "[&>svg]:text-muted-foreground",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Red is the only tone urgent enough to interrupt assistive tech immediately;
// the rest announce politely as status updates.
/** An inline banner for page-level notices, tinted by tone with an optional action or dismiss control. */
export function AlertBanner({ tone, icon: IconComponent, children, action, onDismiss }: AlertBannerProps) {
  return (
    <Alert
      role={tone === StatusTone.Red ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3 rounded-md px-3.5 py-2.5 text-sm",
        ALERT_BANNER_TONE_CLASSES[tone],
        ALERT_BANNER_TONE_ICON_CLASSES[tone],
      )}
    >
      <IconComponent aria-hidden className="mt-0.5 size-4" />
      <AlertDescription className="flex-1 text-foreground">{children}</AlertDescription>
      {action === undefined ? null : <div className="shrink-0">{action}</div>}
      {onDismiss === undefined ? null : (
        <Button variant="ghost" size="icon-xs" aria-label="Dismiss" onClick={onDismiss}>
          <X aria-hidden />
        </Button>
      )}
    </Alert>
  );
}
