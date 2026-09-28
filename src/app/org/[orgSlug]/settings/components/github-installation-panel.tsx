"use client";

import {
  ArrowSquareOut,
  CheckCircle,
  GithubLogo,
  Warning,
} from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  beginGithubInstallation,
  disconnectGithub,
} from "@/app/org/[orgSlug]/actions";
import { SettingsBoxHeader } from "@/app/org/[orgSlug]/settings/components/settings-box-header";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { ACTION_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/errors";
import {
  GITHUB_ACCOUNT_TYPE_LABELS,
  GITHUB_CONNECT_OUTCOME_MESSAGES,
  GITHUB_CONNECT_OUTCOME_TONES,
  GITHUB_CONNECT_PARAM,
  GITHUB_INSTALLATION_STATUS_LABELS,
  GITHUB_INSTALLATION_STATUS_TONES,
} from "@/lib/constants/github-app";
import {
  GithubConnectOutcome,
  GithubInstallationStatus,
} from "@/lib/enums/github-app";
import { StatusTone } from "@/lib/enums/status";
import { removeSearchParam } from "@/lib/helpers/common/remove-search-param";
import type { GithubInstallationSummary } from "@/lib/types/github-app";
import { Button } from "@/shadcn-components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shadcn-components/dialog";
import { AlertBanner } from "@/shared-components/alert-banner";
import { ListBox, ListBoxFooter } from "@/shared-components/list-box";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { StatusLabel } from "@/shared-components/status-label";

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
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <GithubLogo aria-hidden className="size-4" />
        <span className="text-sm font-semibold">
          {installation.accountLogin}
        </span>
        <StatusLabel
          tone={GITHUB_INSTALLATION_STATUS_TONES[installation.status]}
          label={GITHUB_INSTALLATION_STATUS_LABELS[installation.status]}
        />
      </div>
      <p className="text-muted-foreground font-mono text-xs">
        {GITHUB_ACCOUNT_TYPE_LABELS[installation.accountType]} · installation{" "}
        {installation.installationId}
      </p>

      {permissions.length === 0 ? null : (
        <ul
          aria-label="Granted permissions"
          className="flex flex-wrap gap-1.5 font-mono"
        >
          {permissions.map(([name, level]) => (
            <li key={name}>
              <StatusLabel tone={StatusTone.Gray} label={`${name}: ${level}`} />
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
  installation: serverInstallation,
  connectOutcome,
}: GithubInstallationPanelProps) {
  const router = useRouter();
  // Held in state rather than read from the prop: clearing `?github=` below
  // re-renders the page with no outcome, and the banner has to outlive that.
  const [bannerOutcome, setBannerOutcome] = useState(connectOutcome);
  const [isConnecting, setIsConnecting] = useState(false);
  const { state: installation, commit } = useOptimisticAction(serverInstallation);
  const [isConfirmingDisconnect, setIsConfirmingDisconnect] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Syncs the browser's history entry: once the outcome is on screen, a reload
  // or a shared URL should not announce it again.
  useEffect(() => {
    const { pathname, search } = window.location;
    if (!new URLSearchParams(search).has(GITHUB_CONNECT_PARAM)) return;
    router.replace(
      removeSearchParam({ pathname, search, key: GITHUB_CONNECT_PARAM }),
      { scroll: false },
    );
  }, [router]);

  // Catches as well as checks `ok`: a dropped connection rejects instead of
  // returning a failed result.
  async function handleConnectGithub() {
    setIsConnecting(true);
    setErrorMessage(null);

    try {
      const result = await beginGithubInstallation({ organizationId });
      if (!result.ok) {
        setIsConnecting(false);
        setErrorMessage(result.error.message);
        return;
      }
      window.location.assign(result.data.installUrl);
    } catch {
      setIsConnecting(false);
      setErrorMessage(ACTION_FALLBACK_ERROR_MESSAGE);
    }
  }

  // Marked removed rather than cleared, as the server does, so the facts stay
  // on screen with their new status.
  function handleConfirmDisconnectGithub() {
    setIsConfirmingDisconnect(false);
    commit({
      apply: (current) =>
        current === null
          ? null
          : { ...current, status: GithubInstallationStatus.Removed },
      action: () => disconnectGithub({ organizationId }),
    });
  }

  const isConnected =
    installation !== null &&
    installation.status === GithubInstallationStatus.Active;

  return (
    <ListBox>
      <SettingsBoxHeader
        title="GitHub"
        description="Install the app on the GitHub account that will own assessment repositories. It is what lets this workspace create those repositories and follow the work in them."
      />

      <div className="flex flex-col gap-4 px-4 py-4">
        {bannerOutcome === null ? null : (
          <AlertBanner
            tone={GITHUB_CONNECT_OUTCOME_TONES[bannerOutcome]}
            icon={
              bannerOutcome === GithubConnectOutcome.Connected
                ? CheckCircle
                : Warning
            }
            onDismiss={() => setBannerOutcome(null)}
          >
            {GITHUB_CONNECT_OUTCOME_MESSAGES[bannerOutcome]}
          </AlertBanner>
        )}

        {installation === null ? (
          <p className="text-muted-foreground text-sm">Not connected.</p>
        ) : (
          <InstallationFacts installation={installation} />
        )}
      </div>

      <ListBoxFooter>
        <div className="flex w-full flex-col gap-3">
          {errorMessage === null ? null : (
            <AlertBanner tone={StatusTone.Red} icon={Warning}>
              {errorMessage}
            </AlertBanner>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <PrimaryCtaButton
              type="button"
              size="sm"
              disabled={isConnecting}
              className="cursor-pointer"
              onClick={handleConnectGithub}
            >
              <GithubLogo />
              {isConnected ? "Reconfigure on GitHub" : "Connect GitHub"}
              <ArrowSquareOut />
            </PrimaryCtaButton>

            {installation === null ? null : (
              <Button
                type="button"
                size="sm"
                variant="danger"
                disabled={isConnecting}
                className="cursor-pointer"
                onClick={() => setIsConfirmingDisconnect(true)}
              >
                Disconnect
              </Button>
            )}
          </div>
        </div>
      </ListBoxFooter>

      <DisconnectDialog
        isOpen={isConfirmingDisconnect}
        accountLogin={installation?.accountLogin ?? "GitHub"}
        onCancel={() => setIsConfirmingDisconnect(false)}
        onConfirm={handleConfirmDisconnectGithub}
      />
    </ListBox>
  );
}
