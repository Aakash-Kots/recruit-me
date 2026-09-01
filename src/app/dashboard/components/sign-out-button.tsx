"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { SignOut } from "@phosphor-icons/react";
import { signOut } from "@/lib/auth-client";
import { AppRoute } from "@/lib/enums/routes";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Ends the session and returns to the sign-in page. */
export function SignOutButton() {
  const router = useRouter();
  const [isSigningOut, startSignOut] = useTransition();

  function handleSignOut() {
    startSignOut(async () => {
      await signOut();
      // Without the refresh, Next can serve a cached RSC payload that still
      // contains the signed-in dashboard — visible by pressing Back.
      router.replace(AppRoute.Login);
      router.refresh();
    });
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="cursor-pointer"
      disabled={isSigningOut}
      onClick={handleSignOut}
    >
      <SignOut />
      {isSigningOut ? "Signing out…" : "Sign out"}
    </Button>
  );
}
