import { WebhookDeliveryNotFoundError } from "@/lib/errors/webhooks";
import { toGrantedPermissions } from "@/lib/helpers/github-app/to-granted-permissions";
import { toInstallationStatus } from "@/lib/helpers/github-app/to-installation-status";
import { markGithubInstallationStatus } from "@/server/services/github-app/mark-installation-status";
import { findWebhookDelivery } from "@/server/services/webhooks/find-delivery";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SyncInstallationActivityInput = {
  webhookDeliveryId: string;
  installationId: string;
  action: string | null;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The payload is re-read here rather than threaded from the loading step, for
// the same reason a token is never carried across one: the step boundary is not
// a place to park something large or short-lived.
/** Apply an `installation` action to the row it belongs to, if this platform owns it. */
export async function executeSyncInstallationActivity({
  webhookDeliveryId,
  installationId,
  action,
}: SyncInstallationActivityInput): Promise<boolean> {
  try {
    const status = toInstallationStatus(action);
    if (status === null) return false;

    const delivery = await findWebhookDelivery({ webhookDeliveryId });
    if (delivery === null) throw new WebhookDeliveryNotFoundError();

    // GitHub restates the whole permission map on every installation action, so
    // a re-accepted permission set lands without a separate call.
    const permissions = toGrantedPermissions(
      Reflect.get(delivery.payload, "installation") === undefined
        ? undefined
        : Reflect.get(
            delivery.payload["installation"] as object,
            "permissions",
          ),
    );

    return await markGithubInstallationStatus({
      installationId,
      status,
      ...(Object.keys(permissions).length === 0
        ? {}
        : { grantedPermissions: permissions }),
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
