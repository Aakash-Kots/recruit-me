"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "@/lib/auth-client";
import { AUTH_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/auth";
import { AppRoute } from "@/lib/enums/routes";
import { signInSchema } from "@/lib/schemas";
import type { AuthFormState } from "@/lib/types/auth";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INITIAL_FORM_STATE: AuthFormState = { errorMessage: null };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Email and password sign-in through the Better Auth browser SDK. */
export function SignInForm() {
  const router = useRouter();

  const [formState, submitSignIn, isSubmitting] = useActionState(
    async (
      _previousState: AuthFormState,
      formData: FormData,
    ): Promise<AuthFormState> => {
      const parsed = signInSchema.safeParse({
        email: formData.get("email"),
        password: formData.get("password"),
      });
      if (!parsed.success) {
        return {
          errorMessage:
            parsed.error.issues[0]?.message ?? AUTH_FALLBACK_ERROR_MESSAGE,
        };
      }

      const { error } = await signIn.email(parsed.data);
      if (error) {
        return { errorMessage: error.message ?? AUTH_FALLBACK_ERROR_MESSAGE };
      }

      // The cookie is set, but the router still holds the signed-out RSC tree,
      // so the dashboard has to be refetched rather than replayed from cache.
      router.replace(AppRoute.Dashboard);
      router.refresh();
      return INITIAL_FORM_STATE;
    },
    INITIAL_FORM_STATE,
  );

  return (
    <form action={submitSignIn} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>

      {formState.errorMessage ? (
        <p className="text-destructive text-sm" role="alert">
          {formState.errorMessage}
        </p>
      ) : null}

      <Button type="submit" className="w-full cursor-pointer" disabled={isSubmitting}>
        {isSubmitting ? "Signing in…" : "Sign in"}
      </Button>

      {/* Signing up with GitHub creates no password, so that account cannot sign
          in here — and there is no reset email to recover with. */}
      <p className="text-muted-foreground text-center text-xs">
        Signed up with GitHub? Use Continue with GitHub above.
      </p>
    </form>
  );
}
