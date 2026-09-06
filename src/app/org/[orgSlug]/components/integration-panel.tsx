"use client";

import { CalendarCheck, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  connectCalCom,
  disconnectCalCom,
} from "@/app/org/[orgSlug]/actions";
import { env } from "@/env";
import {
  BOOKING_REF_FIELD,
  CAL_SUBSCRIBED_WEBHOOK_EVENTS,
  INTEGRATION_STATUS_LABELS,
} from "@/lib/constants/integrations";
import { IntegrationProvider, IntegrationStatus } from "@/lib/enums/integrations";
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

type SetupChecklistProps = {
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

function SetupChecklist({ webhookUrl, signingSecret }: SetupChecklistProps) {
  return (
    <ol className="text-muted-foreground flex list-decimal flex-col gap-3 pl-4 text-sm">
      <li className="flex flex-col gap-2">
        <span>
          In Cal.com, open Settings → Developer → Webhooks and add a webhook
          pointing here, subscribed to{" "}
          {CAL_SUBSCRIBED_WEBHOOK_EVENTS.join(", ")}.
        </span>
        <SecretField
          label="Subscriber URL"
          value={webhookUrl}
          copyLabel="Copy URL"
        />
        {signingSecret === null ? (
          <span className="text-xs">
            The signing secret was shown once when you connected. Disconnect and
            connect again if you no longer have it.
          </span>
        ) : (
          <SecretField
            label="Secret"
            value={signingSecret}
            copyLabel="Copy secret"
          />
        )}
      </li>
      <li>
        On every event type you send candidates to, open Advanced and add a
        hidden Short Text booking question with the identifier{" "}
        <code className="font-mono text-xs">{BOOKING_REF_FIELD}</code>. Without
        it a booking arrives with no name on it.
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
            The stored key and signing secret are deleted, and bookings stop
            becoming calls. Calls already on your leads are untouched. Connecting
            again mints a new URL and secret, so you would re-add the webhook.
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
    setMintedSecret(result.data.webhookSigningSecret);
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

            <SetupChecklist
              webhookUrl={buildCalWebhookUrl({
                apiBaseUrl: env.NEXT_PUBLIC_API_URL,
                endpointToken: integration.endpointToken,
              })}
              signingSecret={mintedSecret}
            />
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
            <Button
              type="button"
              variant="ghost"
              disabled={isBusy}
              className="cursor-pointer"
              onClick={() => setIsConfirmingDisconnect(true)}
            >
              Disconnect
            </Button>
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
