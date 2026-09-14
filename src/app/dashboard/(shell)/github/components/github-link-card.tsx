import { GithubLogo, Warning } from "@phosphor-icons/react/ssr";
import {
  GITHUB_BASE_URL,
  GITHUB_SYNC_LIVE_STATUSES,
  GITHUB_SYNC_STATUS_LABELS,
  GITHUB_SYNC_STATUS_TONES,
} from "@/lib/constants/github";
import { GithubAuthMode } from "@/lib/enums/auth";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { GithubLinkState, GithubSyncStatus } from "@/lib/enums/github";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { AppRoute } from "@/lib/enums/routes";
import { StatusTone } from "@/lib/enums/status";
import type { GithubConnection, LinkedGithubConnection } from "@/lib/types/github";
import { AlertBanner } from "@/shared-components/alert-banner";
import { EmptyState } from "@/shared-components/empty-state";
import { GithubAuthButton } from "@/shared-components/github-auth-button";
import { ListBox, ListBoxHeader, ListBoxRows } from "@/shared-components/list-box";
import { ListBoxDetailRow } from "@/shared-components/list-box-detail-row";
import { LiveDot } from "@/shared-components/live-dot";
import { LocalDateTime } from "@/shared-components/local-date-time";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GithubLinkCardProps = {
  connection: GithubConnection;
  /** Copy carried back on the OAuth redirect, when linking failed. */
  callbackErrorMessage: string | null;
};

type GithubConnectionHeaderProps = {
  connection: GithubConnection;
};

type GithubConnectionBannersProps = {
  connection: GithubConnection;
  callbackErrorMessage: string | null;
};

type GithubLinkDetailsProps = {
  connection: LinkedGithubConnection;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function GithubConnectionHeader({ connection }: GithubConnectionHeaderProps) {
  const isLinked = connection.state === GithubLinkState.Linked;
  const isSyncing =
    isLinked &&
    connection.syncStatus !== null &&
    GITHUB_SYNC_LIVE_STATUSES.includes(connection.syncStatus);

  return (
    <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
      <div className="flex items-center gap-2">
        {isSyncing ? <LiveDot /> : null}
        <h2 className="text-sm font-semibold">Connection</h2>
      </div>
      {isLinked ? (
        <div className="shrink-0">
          <GithubAuthButton
            mode={GithubAuthMode.Link}
            label="Reconnect GitHub"
            callbackUrl={AppRoute.Github}
            errorCallbackUrl={AppRoute.Github}
          />
        </div>
      ) : null}
    </ListBoxHeader>
  );
}

function GithubConnectionBanners({
  connection,
  callbackErrorMessage,
}: GithubConnectionBannersProps) {
  // lastSyncError is deliberately not rendered: it carries raw GraphQL and
  // token failure text that means nothing to a candidate.
  const isSyncFailed =
    connection.state === GithubLinkState.Linked &&
    connection.syncStatus === GithubSyncStatus.Failed;

  if (callbackErrorMessage === null && !isSyncFailed) return null;

  return (
    <div className="border-border flex flex-col gap-2 border-b p-4">
      {callbackErrorMessage === null ? null : (
        <AlertBanner tone={StatusTone.Red} icon={Warning}>
          {callbackErrorMessage}
        </AlertBanner>
      )}
      {isSyncFailed ? (
        <AlertBanner tone={StatusTone.Red} icon={Warning}>
          The last sync did not finish. Reconnecting queues another attempt,
          which may not start until tomorrow.
        </AlertBanner>
      ) : null}
    </div>
  );
}

function GithubLinkDetails({ connection }: GithubLinkDetailsProps) {
  // A null status means the workflow has not written its row yet, which reads
  // to a candidate the same as being queued.
  const syncStatus = connection.syncStatus ?? GithubSyncStatus.Pending;

  return (
    <ListBoxRows>
      <ListBoxDetailRow label="Account">
        {connection.login ? (
          <a
            href={`${GITHUB_BASE_URL}/${connection.login}`}
            target="_blank"
            rel="noreferrer"
            className="focus-visible:ring-ring/50 cursor-pointer rounded-sm font-mono underline-offset-4 outline-none hover:underline focus-visible:ring-[3px]"
          >
            @{connection.login}
          </a>
        ) : (
          <span className="text-muted-foreground">Reading from GitHub…</span>
        )}
      </ListBoxDetailRow>

      <ListBoxDetailRow label="Sync">
        <StatusLabel
          tone={GITHUB_SYNC_STATUS_TONES[syncStatus]}
          label={GITHUB_SYNC_STATUS_LABELS[syncStatus]}
        />
      </ListBoxDetailRow>

      {connection.lastSyncedAt ? (
        <ListBoxDetailRow label="Last synced">
          <LocalDateTime value={connection.lastSyncedAt} />
        </ListBoxDetailRow>
      ) : null}
    </ListBoxRows>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** GitHub connection state plus the button that opens or repairs the link. */
export function GithubLinkCard({
  connection,
  callbackErrorMessage,
}: GithubLinkCardProps) {
  return (
    <ListBox>
      <GithubConnectionHeader connection={connection} />
      <GithubConnectionBanners
        connection={connection}
        callbackErrorMessage={callbackErrorMessage}
      />
      {connection.state === GithubLinkState.Linked ? (
        <GithubLinkDetails connection={connection} />
      ) : (
        <EmptyState
          placement={EmptyStatePlacement.InBox}
          icon={GithubLogo}
          title="GitHub isn't connected"
          description="Connect GitHub to build evidence from what you shipped."
          action={
            <GithubAuthButton
              mode={GithubAuthMode.Link}
              label="Connect GitHub"
              callbackUrl={AppRoute.Github}
              errorCallbackUrl={AppRoute.Github}
            />
          }
        />
      )}
    </ListBox>
  );
}
