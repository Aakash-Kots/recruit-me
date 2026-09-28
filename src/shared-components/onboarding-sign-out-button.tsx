"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "@/lib/auth-client";
import { AppRoute } from "@/lib/enums/routes";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Lets someone who signed in with the wrong account leave onboarding. */
export function OnboardingSignOutButton() {
  const router = useRouter();
  const [isSigningOut, startSignOut] = useTransition();

  function handleSignOut() {
    startSignOut(async () => {
      await signOut();
      // Without the refresh, Next can serve a cached RSC payload that still
      // renders this page for the account that just signed out.
      router.replace(AppRoute.Login);
      router.refresh();
    });
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="text-muted-foreground cursor-pointer"
      disabled={isSigningOut}
      onClick={handleSignOut}
    >
      {isSigningOut ? "Signing out…" : "Sign out"}
    </Button>
  );
}
