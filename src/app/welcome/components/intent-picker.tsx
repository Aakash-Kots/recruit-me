"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  CircleNotch,
  Code,
  XCircle,
  type Icon,
} from "@phosphor-icons/react";
import { chooseIntent } from "@/app/welcome/actions";
import {
  GLASS_SECONDARY_CLASSES,
  GLASS_SURFACE_CLASSES,
} from "@/lib/constants/glass";
import {
  INTENT_OPTION_COPY,
  INTENT_OPTION_ORDER,
  WELCOME_HEADING,
  WELCOME_SUBHEADING,
} from "@/lib/constants/onboarding";
import { UserPrimaryIntent } from "@/lib/enums/onboarding";
import { StatusTone } from "@/lib/enums/status";
import { cn } from "@/lib/helpers/common/cn";
import { AlertBanner } from "@/shared-components/alert-banner";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IntentPickerProps = {
  /** Already resolved by resolveSafeCallbackPath. */
  callbackPath: string;
};

type IntentOptionCardProps = {
  intent: UserPrimaryIntent;
  isPending: boolean;
  isDisabled: boolean;
  onChoose: (intent: UserPrimaryIntent) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INTENT_OPTION_ICONS: Record<UserPrimaryIntent, Icon> = {
  [UserPrimaryIntent.Hiring]: Briefcase,
  [UserPrimaryIntent.Assessment]: Code,
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A raw button because the card carries its own glass design, not a Button variant's.
/** One intent, committed the moment it's clicked. */
function IntentOptionCard({
  intent,
  isPending,
  isDisabled,
  onChoose,
}: IntentOptionCardProps) {
  const OptionIcon = INTENT_OPTION_ICONS[intent];
  const copy = INTENT_OPTION_COPY[intent];

  return (
    <button
      type="button"
      disabled={isDisabled}
      aria-busy={isPending}
      onClick={() => onChoose(intent)}
      className={cn(
        GLASS_SURFACE_CLASSES,
        GLASS_SECONDARY_CLASSES,
        "focus-visible:ring-ring/50 flex cursor-pointer flex-col items-start gap-4 rounded-xl p-6 text-left transition-all outline-none hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-[3px] disabled:cursor-default disabled:hover:translate-y-0",
        isPending && "border-primary",
        isDisabled && !isPending && "opacity-50",
      )}
    >
      <span className="bg-muted text-foreground inline-flex size-11 items-center justify-center rounded-lg">
        {isPending ? (
          <CircleNotch
            aria-hidden
            className="size-5 animate-spin motion-reduce:animate-none"
          />
        ) : (
          <OptionIcon aria-hidden className="size-5" />
        )}
      </span>
      <span className="flex flex-col gap-1.5">
        <span className="text-foreground text-lg font-semibold tracking-tight">
          {copy.title}
        </span>
        <span className="text-muted-foreground text-sm text-pretty">
          {copy.description}
        </span>
      </span>
    </button>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Not optimistic: choosing navigates to a server-resolved destination, so the
// chosen card shows pending feedback until the action answers.
/** The "What are you here for?" question: one click saves the answer and moves on. */
export function IntentPicker({ callbackPath }: IntentPickerProps) {
  const router = useRouter();
  const [pendingIntent, setPendingIntent] = useState<UserPrimaryIntent | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [, startChoosing] = useTransition();

  function handleChooseIntent(intent: UserPrimaryIntent) {
    setPendingIntent(intent);
    setErrorMessage(null);
    startChoosing(async () => {
      const result = await chooseIntent({ intent, callbackPath });
      if (!result.ok) {
        setPendingIntent(null);
        setErrorMessage(result.error.message);
        return;
      }
      router.replace(result.data.destinationPath);
    });
  }

  return (
    <>
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          {WELCOME_HEADING}
        </h1>
        <p className="text-muted-foreground text-sm text-pretty">
          {WELCOME_SUBHEADING}
        </p>
      </div>

      <div className="grid w-full gap-4 sm:grid-cols-2">
        {INTENT_OPTION_ORDER.map((intent) => (
          <IntentOptionCard
            key={intent}
            intent={intent}
            isPending={pendingIntent === intent}
            isDisabled={pendingIntent !== null}
            onChoose={handleChooseIntent}
          />
        ))}
      </div>

      {errorMessage === null ? null : (
        <AlertBanner tone={StatusTone.Red} icon={XCircle}>
          {errorMessage}
        </AlertBanner>
      )}
    </>
  );
}
