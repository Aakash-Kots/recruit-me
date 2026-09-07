import { AppError } from "@/lib/errors/common";

// /////////////////////////////////////////////
/* Errors */
// /////////////////////////////////////////////

/** The caller is signed in but does not hold the platform admin role. */
export class PlatformAdminRequiredError extends AppError {
  constructor(message = "This action is restricted to platform administrators") {
    super("PLATFORM_ADMIN_REQUIRED", message);
  }
}
