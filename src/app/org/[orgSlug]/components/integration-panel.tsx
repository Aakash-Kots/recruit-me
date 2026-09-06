"use client";

import {
  ArrowsClockwise,
  CalendarCheck,
  CheckCircle,
  Warning,
} from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  connectCalCom,
  disconnectCalCom,
  rotateCalWebhookSecret,
} from "@/app/org/[orgSlug]/actions";
import { env } from "@/env";
import {
  BOOKING_REF_FIELD,
  CAL_SUBSCRIBED_WEBHOOK_EVENTS,
  INTEGRATION_STATUS_LABELS,
} from "@/lib/constants/integrations";
import {
  CalSetupMode,
  IntegrationProvider,
  IntegrationStatus,
} from "@/lib/enums/integrations";
import { buildCalWebhookUrl } from "@/lib/helpers/integrations/build-cal-webhook-url";
import type { IntegrationSummary } from "@/lib/types/integrations";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Badge } from "@/shadcn-components/badge";
import { Button } from "@/shadcn-components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shadcn-components/dialog";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { CopyValueButton } from "@/shared-components/copy-value-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IntegrationPanelProps = {
  organizationId: string;
  integration: IntegrationSummary | null;
};

type SecretFieldProps = {
  label: string;
  value: string;
  copyLabel: string;
};

// A discriminated union rather than optional fields, because the two modes
// share no data: the provisioned one deliberately has no URL and no secret to
// render, and giving it nullable ones would invite showing them.
type SetupGuideProps =
  | { mode: CalSetupMode.Provisioned }
  | {
      mode: CalSetupMode.Manual;
      webhookUrl: string;
      /** Shown only on the render that minted it; nothing can read it back. */
      signingSecret: string | null;
    };

type DisconnectDialogProps = {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SecretField({ label, value, copyLabel }: SecretFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium">{label}</span>
      <div className="flex items-center gap-2">
        <code className="bg-muted text-muted-foreground min-w-0 flex-1 truncate rounded-md px-2 py-1.5 font-mono text-xs">
          {value}
        </code>
        <CopyValueButton value={value} label={copyLabel} />
      </div>
    </div>
  );
}

function SetupGuide(props: SetupGuideProps) {
  if (props.mode === CalSetupMode.Provisioned) {
    return (
      <div className="flex flex-col gap-3">
        <div className="text-muted-foreground flex items-start gap-2 text-sm">
          <CheckCircle className="text-primary mt-0.5 shrink-0" />
          <span>
            Cal.com is wired up. The webhook, its {""}
            {CAL_SUBSCRIBED_WEBHOOK_EVENTS.length} triggers and the signing
            secret were all set up for you, and nobody has to hold the secret
            for it to keep working.
          </span>
        </div>
        <ol className="text-muted-foreground flex list-decimal flex-col gap-2 pl-4 text-sm">
          <li>
            Save a Cal.com link in Meeting links above, then book through it
            once. A link is not sendable until a booking has come back through
            it.
          </li>
        </ol>
      </div>
    );
  }

  return (
    <ol className="text-muted-foreground flex list-decimal flex-col gap-3 pl-4 text-sm">
      <li className="flex flex-col gap-2">
        <span>
          Your key could not manage webhooks, so add one by hand: in Cal.com,
          open Settings → Developer → Webhooks and point it here, subscribed to{" "}
          {CAL_SUBSCRIBED_WEBHOOK_EVENTS.join(", ")}.
        </span>
        <SecretField
          label="Subscriber URL"
          value={props.webhookUrl}
          copyLabel="Copy URL"
        />
        {props.signingSecret === null ? (
          <span className="text-xs">
            The signing secret was shown once when you connected. Disconnect and
            connect again if you no longer have it.
          </span>
        ) : (
          <SecretField
            label="Secret"
            value={props.signingSecret}
            copyLabel="Copy secret"
          />
        )}
      </li>
      <li>
        Optional, but worth doing: on the event types you send candidates to,
        open Advanced and add a hidden Short Text booking question with the
        identifier{" "}
        <code className="font-mono text-xs">{BOOKING_REF_FIELD}</code>. Bookings
        are attributed through the link&apos;s metadata without it; the question
        is a second carrier for the cases metadata does not survive.
      </li>
      <li>
        Back in Meeting links above, verify each Cal.com link. A link is not
        sendable until one booking has come back through it carrying its token.
      </li>
    </ol>
  );
}

function DisconnectDialog({
  isOpen,
  onCancel,
  onConfirm,
}: DisconnectDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Disconnect Cal.com?</DialogTitle>
          <DialogDescription>
            The stored key and signing secret are deleted, the webhook is
            removed from Cal.com, and bookings stop becoming calls. Calls
            already on your leads are untouched. Connecting again sets the
            webhook up from scratch.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            className="cursor-pointer"
            onClick={onCancel}
          >
            Keep it
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="cursor-pointer"
            onClick={onConfirm}
          >
            Disconnect
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The API key is posted once and sealed; nothing reads it back, so the panel
// never renders it. The signing secret is minted here rather than in Cal.com,
// which is why it is shown exactly once and only right after connecting.
/** Connects this workspace's own Cal.com account and shows how to finish setup. */
export function IntegrationPanel({
  organizationId,
  integration,
}: IntegrationPanelProps) {
  const router = useRouter();
  const [apiKey, setApiKey] = useState("");
  const [mintedSecret, setMintedSecret] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isConfirmingDisconnect, setIsConfirmingDisconnect] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rotatedUntil, setRotatedUntil] = useState<Date | null>(null);

  async function handleConnect() {
    setIsBusy(true);
    setErrorMessage(null);

    const result = await connectCalCom({ organizationId, apiKey });
    setIsBusy(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }
    setApiKey("");
    // Only worth showing when the operator has to paste it somewhere; on the
    // provisioned path Cal.com already has it and nobody should see it.
    setMintedSecret(
      result.data.wasProvisioned ? null : result.data.webhookSigningSecret,
    );
    router.refresh();
  }

  async function handleRotate() {
    setIsBusy(true);
    setErrorMessage(null);

    const result = await rotateCalWebhookSecret({
      organizationId,
      provider: IntegrationProvider.CalCom,
    });
    setIsBusy(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }
    setRotatedUntil(result.data.previousSecretExpiresAt);
    router.refresh();
  }

  async function handleDisconnect() {
    setIsConfirmingDisconnect(false);
    setIsBusy(true);
    setErrorMessage(null);

    const result = await disconnectCalCom({
      organizationId,
      provider: IntegrationProvider.CalCom,
    });
    setIsBusy(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }
    setMintedSecret(null);
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cal.com</CardTitle>
        <CardDescription>
          Connect your own Cal.com account and a candidate booking one of your
          links writes the call itself — the time, the meeting URL, and every
          reschedule after it. Scheduling by hand keeps working either way.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {integration === null ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cal-api-key">Cal.com API key</Label>
              <Input
                id="cal-api-key"
                type="password"
                value={apiKey}
                autoComplete="off"
                placeholder="cal_live_…"
                onChange={(event) => setApiKey(event.target.value)}
              />
            </div>
            <span className="text-muted-foreground text-xs">
              Settings → Developer → API keys in Cal.com. It is checked against
              Cal.com before anything is stored, then encrypted at rest.
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  integration.status === IntegrationStatus.Active
                    ? "secondary"
                    : "destructive"
                }
              >
                {INTEGRATION_STATUS_LABELS[integration.status]}
              </Badge>
              {integration.externalAccountLabel === null ? null : (
                <span className="text-muted-foreground text-xs">
                  {integration.externalAccountLabel}
                </span>
              )}
            </div>

            {integration.webhookProvisionedAt === null ? (
              <SetupGuide
                mode={CalSetupMode.Manual}
                webhookUrl={buildCalWebhookUrl({
                  apiBaseUrl: env.NEXT_PUBLIC_API_URL,
                  endpointToken: integration.endpointToken,
                })}
                signingSecret={mintedSecret}
              />
            ) : (
              <SetupGuide mode={CalSetupMode.Provisioned} />
            )}

            {rotatedUntil === null ? null : (
              <Alert>
                <CheckCircle />
                <AlertDescription>
                  New signing secret is live. The old one keeps working until{" "}
                  {rotatedUntil.toLocaleString()}, so bookings already in flight
                  are not lost.
                </AlertDescription>
              </Alert>
            )}
          </div>
        )}

        {errorMessage === null ? null : (
          <Alert variant="destructive">
            <Warning />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}

        <div className="flex items-center gap-2">
          {integration === null ? (
            <Button
              type="button"
              disabled={isBusy || apiKey.trim() === ""}
              className="w-fit cursor-pointer"
              onClick={handleConnect}
            >
              <CalendarCheck />
              Connect Cal.com
            </Button>
          ) : (
            <>
              {integration.webhookProvisionedAt === null ? null : (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isBusy}
                  className="cursor-pointer"
                  onClick={handleRotate}
                >
                  <ArrowsClockwise />
                  Replace signing secret
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                disabled={isBusy}
                className="cursor-pointer"
                onClick={() => setIsConfirmingDisconnect(true)}
              >
                Disconnect
              </Button>
            </>
          )}
        </div>
      </CardContent>

      <DisconnectDialog
        isOpen={isConfirmingDisconnect}
        onCancel={() => setIsConfirmingDisconnect(false)}
        onConfirm={handleDisconnect}
      />
    </Card>
  );
}
