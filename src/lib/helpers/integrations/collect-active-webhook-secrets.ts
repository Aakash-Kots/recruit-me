// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CollectActiveWebhookSecretsInput = {
  currentSecret: string;
  /** Null unless a rotation is in flight; already opened by the caller. */
  previousSecret: string | null;
  previousSecretExpiresAt: Date | null;
  now: Date;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Expiry is enforced here rather than by a sweep, so a secret that outlived its
// window stops verifying even if nothing has got round to clearing the column.
/** Every secret a delivery may currently be signed with, newest first. */
export function collectActiveWebhookSecrets({
  currentSecret,
  previousSecret,
  previousSecretExpiresAt,
  now,
}: CollectActiveWebhookSecretsInput): string[] {
  if (previousSecret === null || previousSecretExpiresAt === null) {
    return [currentSecret];
  }
  if (previousSecretExpiresAt.getTime() <= now.getTime()) {
    return [currentSecret];
  }

  return [currentSecret, previousSecret];
}
