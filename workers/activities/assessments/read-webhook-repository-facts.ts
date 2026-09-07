// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WebhookRepositoryFacts = {
  /** GitHub's numeric repository id, as text to match the stored join key. */
  githubRepoId: string;
  fullName: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The `repository` object is present on both `member` and `repository`
// deliveries. Its numeric id is the only thing that ties a delivery back to an
// assessment repository, so a payload without one is not one of ours.
/** Read the repository id and full name from a webhook payload, or null. */
export function readWebhookRepositoryFacts(
  payload: Record<string, unknown>,
): WebhookRepositoryFacts | null {
  const repository = payload["repository"];
  if (typeof repository !== "object" || repository === null) return null;

  const id = Reflect.get(repository, "id");
  const fullName = Reflect.get(repository, "full_name");
  if (typeof id !== "number" && typeof id !== "string") return null;
  if (typeof fullName !== "string") return null;

  return { githubRepoId: String(id), fullName };
}
