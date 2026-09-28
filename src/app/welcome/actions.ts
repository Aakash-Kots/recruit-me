"use server";
import { AppRoute } from "@/lib/enums/routes";
import { resolveSafeCallbackPath } from "@/lib/helpers/auth/resolve-safe-callback-path";
import { resolveIntentHome } from "@/lib/helpers/onboarding/resolve-intent-home";
import { argumentlessActionSchema, chooseIntentSchema } from "@/lib/schemas";
import type { IntentChoiceResult } from "@/lib/types/onboarding";
import { createAuthenticatedAction } from "@/server/action-helpers";
import { clearOnboardingTourDismissed } from "@/server/services/onboarding/clear-onboarding-tour-dismissed";
import { setPrimaryIntent } from "@/server/services/onboarding/set-primary-intent";

// /////////////////////////////////////////////
/* Actions */
// /////////////////////////////////////////////

// No refreshRouter: the picker navigates away on success, and the destination
// renders fresh; the callback is re-checked because the client sent it back.
// /org only redirects a workspace-less user on to /org/new, so skip that hop.
/** Save the /welcome answer and return where the account should go next. */
export const chooseIntent = createAuthenticatedAction({
  schema: chooseIntentSchema,
  handler: async ({ input, user }): Promise<IntentChoiceResult> => {
    const { hasWorkspace } = await setPrimaryIntent({
      userId: user.id,
      intent: input.intent,
    });
    const destinationPath = resolveIntentHome({
      intent: input.intent,
      callbackPath: resolveSafeCallbackPath(input.callbackPath),
    });
    return {
      destinationPath:
        destinationPath === AppRoute.OrgRoot && !hasWorkspace
          ? AppRoute.OrgNew
          : destinationPath,
    };
  },
});

/** Bring the guided tour back from the account menu. */
export const restartOnboardingTour = createAuthenticatedAction({
  schema: argumentlessActionSchema,
  refreshRouter: true,
  handler: ({ user }) => clearOnboardingTourDismissed({ userId: user.id }),
});
