"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { signUp } from "@/lib/auth-client";
import { AUTH_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/auth";
import { AppRoute } from "@/lib/enums/routes";
import { signUpSchema } from "@/lib/schemas";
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

/** Email and password sign-up through the Better Auth browser SDK. */
export function SignUpForm() {
  const router = useRouter();

  const [formState, submitSignUp, isSubmitting] = useActionState(
    async (
      _previousState: AuthFormState,
      formData: FormData,
    ): Promise<AuthFormState> => {
      const parsed = signUpSchema.safeParse({
        name: formData.get("name"),
        email: formData.get("email"),
        password: formData.get("password"),
      });
      if (!parsed.success) {
        return {
          errorMessage:
            parsed.error.issues[0]?.message ?? AUTH_FALLBACK_ERROR_MESSAGE,
        };
      }

      const { error } = await signUp.email(parsed.data);
      if (error) {
        return { errorMessage: error.message ?? AUTH_FALLBACK_ERROR_MESSAGE };
      }

      // autoSignIn is on by default, so the cookie is already set; the router
      // still holds the signed-out RSC tree and has to refetch.
      router.replace(AppRoute.Dashboard);
      router.refresh();
      return INITIAL_FORM_STATE;
    },
    INITIAL_FORM_STATE,
  );

  return (
    <form action={submitSignUp} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="name">Name</Label>
        <Input
          id="name"
          name="name"
          type="text"
          autoComplete="name"
          placeholder="Ada Lovelace"
          required
        />
      </div>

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
          autoComplete="new-password"
          required
        />
        <p className="text-muted-foreground text-xs">At least 8 characters.</p>
      </div>

      {formState.errorMessage ? (
        <p className="text-destructive text-sm" role="alert">
          {formState.errorMessage}
        </p>
      ) : null}

      <Button
        type="submit"
        className="w-full cursor-pointer"
        disabled={isSubmitting}
      >
        {isSubmitting ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}
