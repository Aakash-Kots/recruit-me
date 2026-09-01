import { Warning } from "@phosphor-icons/react/ssr";
import { GITHUB_SYNC_STATUS_LABELS } from "@/lib/constants/github";
import { GithubAuthMode } from "@/lib/enums/auth";
import { GithubLinkState, GithubSyncStatus } from "@/lib/enums/github";
import { AppRoute } from "@/lib/enums/routes";
import type { GithubConnection, LinkedGithubConnection } from "@/lib/types/github";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";
import { GithubAuthButton } from "@/shared-components/github-auth-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GithubLinkCardProps = {
  connection: GithubConnection;
  /** Copy carried back on the OAuth redirect, when linking failed. */
  callbackErrorMessage: string | null;
};

type GithubLinkDetailsProps = {
  connection: LinkedGithubConnection;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function GithubLinkDetails({ connection }: GithubLinkDetailsProps) {
  return (
    <dl className="flex flex-col gap-2 text-sm">
      <div className="flex items-center justify-between gap-4">
        <dt className="text-muted-foreground">Account</dt>
        <dd className="font-mono">
          {connection.login ? `@${connection.login}` : "Reading from GitHub…"}
        </dd>
      </div>

      <div className="flex items-center justify-between gap-4">
        <dt className="text-muted-foreground">Sync</dt>
        <dd>
          {/* A null status means the workflow has not written its row yet, which
              reads to a candidate the same as being queued. */}
          {
            GITHUB_SYNC_STATUS_LABELS[
              connection.syncStatus ?? GithubSyncStatus.Pending
            ]
          }
        </dd>
      </div>

      {connection.lastSyncedAt ? (
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Last synced</dt>
          <dd>
            {/* An ISO slice, not a locale format: the server's timezone is not
                the reader's, and the mismatch would hydrate inconsistently. */}
            <time dateTime={connection.lastSyncedAt.toISOString()}>
              {connection.lastSyncedAt.toISOString().slice(0, 10)}
            </time>
          </dd>
        </div>
      ) : null}
    </dl>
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
  const isLinked = connection.state === GithubLinkState.Linked;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">GitHub</CardTitle>
        <CardDescription>
          {isLinked
            ? "Your public repositories and commits feed your profile."
            : "Connect GitHub to build evidence from what you shipped."}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {callbackErrorMessage ? (
          <Alert variant="destructive">
            <Warning weight="fill" />
            <AlertDescription>{callbackErrorMessage}</AlertDescription>
          </Alert>
        ) : null}

        {connection.state === GithubLinkState.Linked ? (
          <GithubLinkDetails connection={connection} />
        ) : null}

        {/* lastSyncError is deliberately not rendered — it carries raw GraphQL
            and token failure text that means nothing to a candidate. */}
        {connection.state === GithubLinkState.Linked &&
        connection.syncStatus === GithubSyncStatus.Failed ? (
          <Alert variant="destructive">
            <Warning weight="fill" />
            <AlertDescription>
              The last sync did not finish. Reconnecting queues another attempt,
              which may not start until tomorrow.
            </AlertDescription>
          </Alert>
        ) : null}

        <GithubAuthButton
          mode={GithubAuthMode.Link}
          label={isLinked ? "Reconnect GitHub" : "Connect GitHub"}
          callbackUrl={AppRoute.Dashboard}
          errorCallbackUrl={AppRoute.Dashboard}
        />
      </CardContent>
    </Card>
  );
}
