"use client";

import {
  ArrowSquareOut,
  CheckCircle,
  GithubLogo,
  Warning,
} from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  beginGithubInstallation,
  disconnectGithub,
} from "@/app/org/[orgSlug]/actions";
import {
  GITHUB_CONNECT_OUTCOME_MESSAGES,
  GITHUB_INSTALLATION_STATUS_LABELS,
} from "@/lib/constants/github-app";
import {
  GithubConnectOutcome,
  GithubInstallationStatus,
} from "@/lib/enums/github-app";
import type { GithubInstallationSummary } from "@/lib/types/github-app";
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

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GithubInstallationPanelProps = {
  organizationId: string;
  installation: GithubInstallationSummary | null;
  /** How the last return from GitHub ended, read off the URL by the page. */
  connectOutcome: GithubConnectOutcome | null;
};

type InstallationFactsProps = {
  installation: GithubInstallationSummary;
};

type DisconnectDialogProps = {
  isOpen: boolean;
  accountLogin: string;
  onCancel: () => void;
  onConfirm: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function InstallationFacts({ installation }: InstallationFactsProps) {
  const permissions = Object.entries(installation.grantedPermissions);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{installation.accountLogin}</span>
        <Badge
          variant={
            installation.status === GithubInstallationStatus.Active
              ? "secondary"
              : "destructive"
          }
        >
          {GITHUB_INSTALLATION_STATUS_LABELS[installation.status]}
        </Badge>
        <span className="text-muted-foreground text-xs">
          {installation.accountType} · installation {installation.installationId}
        </span>
      </div>

      {permissions.length === 0 ? null : (
        <ul className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs">
          {permissions.map(([name, level]) => (
            <li key={name}>
              {name}: {level}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DisconnectDialog({
  isOpen,
  accountLogin,
  onCancel,
  onConfirm,
}: DisconnectDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Disconnect GitHub?</DialogTitle>
          <DialogDescription>
            This uninstalls the app from {accountLogin} on GitHub as well, so it
            stops seeing anything there. You can connect it again at any time.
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

// Connect leaves the app entirely: the install URL is signed server-side and the
// browser is handed to GitHub, which returns to /api/github/setup.
/** Connects the workspace's GitHub App installation, and shows what it granted. */
export function GithubInstallationPanel({
  organizationId,
  installation,
  connectOutcome,
}: GithubInstallationPanelProps) {
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);
  const [isConfirmingDisconnect, setIsConfirmingDisconnect] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleConnect() {
    setIsBusy(true);
    setErrorMessage(null);

    const result = await beginGithubInstallation({ organizationId });
    if (!result.ok) {
      setIsBusy(false);
      setErrorMessage(result.error.message);
      return;
    }
    window.location.assign(result.data.installUrl);
  }

  async function handleDisconnect() {
    setIsConfirmingDisconnect(false);
    setIsBusy(true);
    setErrorMessage(null);

    const result = await disconnectGithub({ organizationId });
    setIsBusy(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  const isConnected =
    installation !== null &&
    installation.status === GithubInstallationStatus.Active;

  return (
    <Card>
      <CardHeader>
        <CardTitle>GitHub</CardTitle>
        <CardDescription>
          Install the app on the GitHub account that will own assessment
          repositories. It is what lets this workspace create those repositories
          and follow the work in them.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {connectOutcome === null ? null : (
          <Alert
            variant={
              connectOutcome === GithubConnectOutcome.Connected
                ? "default"
                : "destructive"
            }
          >
            {connectOutcome === GithubConnectOutcome.Connected ? (
              <CheckCircle />
            ) : (
              <Warning />
            )}
            <AlertDescription>
              {GITHUB_CONNECT_OUTCOME_MESSAGES[connectOutcome]}
            </AlertDescription>
          </Alert>
        )}

        {installation === null ? (
          <p className="text-muted-foreground text-sm">Not connected.</p>
        ) : (
          <InstallationFacts installation={installation} />
        )}

        {errorMessage === null ? null : (
          <Alert variant="destructive">
            <Warning />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}

        <div className="flex items-center gap-2">
          <Button
            type="button"
            disabled={isBusy}
            className="w-fit cursor-pointer"
            onClick={handleConnect}
          >
            <GithubLogo />
            {isConnected ? "Reconfigure on GitHub" : "Connect GitHub"}
            <ArrowSquareOut />
          </Button>

          {installation === null ? null : (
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
        accountLogin={installation?.accountLogin ?? "GitHub"}
        onCancel={() => setIsConfirmingDisconnect(false)}
        onConfirm={handleDisconnect}
      />
    </Card>
  );
}
