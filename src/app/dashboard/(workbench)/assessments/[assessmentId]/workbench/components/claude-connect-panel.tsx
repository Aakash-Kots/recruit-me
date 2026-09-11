"use client";

import { useState } from "react";
import {
  ArrowLeft,
  LockKey,
  PlugsConnected,
  Sparkle,
  Warning,
} from "@phosphor-icons/react";
import { disconnectAgentCredential } from "@/app/dashboard/actions";
import { WORKBENCH_PROTOCOL_VERSION } from "@/lib/constants/workbench";
import {
  AgentCredentialStatus,
  AgentProviderKind,
  ControlClientFrameKind,
  WorkbenchChannel,
} from "@/lib/enums/workbench";
import type {
  AgentCredentialView,
  WorkbenchSocketHandle,
} from "@/lib/types/workbench";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";
import { ClaudeSetupTerminal } from "./claude-setup-terminal";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaudeConnectPanelProps = {
  /** The candidate's credential as last known; null when none has been connected. */
  credential: AgentCredentialView | null;
  socket: WorkbenchSocketHandle;
  /** Called after an at-rest revoke so the shell drops back to the connect prompt. */
  onDisconnected: () => void;
};

type ClaudeConnectPromptProps = {
  isReconnect: boolean;
  onConnect: () => void;
};

type ClaudeConnectedDetailsProps = {
  credential: AgentCredentialView;
  isDisconnecting: boolean;
  errorMessage: string | null;
  onDisconnect: () => void;
};

type ClaudeSetupStageProps = {
  socket: WorkbenchSocketHandle;
  onCancel: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The candidate's own subscription, never the company's: the copy says so plainly
// because the whole trust model rests on the candidate understanding it.
function ClaudeConnectPrompt({ isReconnect, onConnect }: ClaudeConnectPromptProps) {
  return (
    <Card className="max-w-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkle aria-hidden className="text-muted-foreground size-4" />
          {isReconnect ? "Reconnect Claude" : "Connect Claude"}
        </CardTitle>
        <CardDescription>
          {isReconnect
            ? "Your saved token stopped working. Connect again to keep using the agent."
            : "The agent runs on your own Claude subscription. Connect it to start working."}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <div className="text-muted-foreground flex items-start gap-2 text-sm text-pretty">
          <LockKey aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            Your code stays in this sandbox. We store only a sealed token, on your
            device&apos;s behalf, that we can forget the moment you disconnect.
          </span>
        </div>

        <Button
          type="button"
          className="cursor-pointer self-start"
          onClick={onConnect}
        >
          <PlugsConnected aria-hidden />
          {isReconnect ? "Reconnect Claude" : "Connect Claude"}
        </Button>
      </CardContent>
    </Card>
  );
}

function ClaudeConnectedDetails({
  credential,
  isDisconnecting,
  errorMessage,
  onDisconnect,
}: ClaudeConnectedDetailsProps) {
  return (
    <Card className="max-w-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkle aria-hidden className="text-muted-foreground size-4" />
          Claude connected
        </CardTitle>
        <CardDescription>
          The agent runs on your subscription. Disconnecting forgets the sealed
          token immediately.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-muted-foreground">Token</dt>
            <dd className="font-mono">
              {credential.tokenHint === null
                ? "••••"
                : `•••• ${credential.tokenHint}`}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-4">
            <dt className="text-muted-foreground">Connected</dt>
            <dd>
              {/* An ISO slice, not a locale format: the server's timezone is not
                  the reader's, and the mismatch would hydrate inconsistently. */}
              <time dateTime={credential.connectedAt.toISOString()}>
                {credential.connectedAt.toISOString().slice(0, 10)}
              </time>
            </dd>
          </div>
        </dl>

        {errorMessage === null ? null : (
          <Alert variant="destructive">
            <Warning weight="fill" />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}

        <Button
          type="button"
          variant="outline"
          className="cursor-pointer self-start"
          disabled={isDisconnecting}
          onClick={onDisconnect}
        >
          {isDisconnecting ? "Disconnecting…" : "Disconnect"}
        </Button>
      </CardContent>
    </Card>
  );
}

function ClaudeSetupStage({ socket, onCancel }: ClaudeSetupStageProps) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium">Connecting Claude</span>
          <ol className="text-muted-foreground list-inside list-decimal text-xs text-pretty">
            <li>Open the link the terminal prints and sign in.</li>
            <li>Approve the request on Anthropic&apos;s site.</li>
            <li>Paste the code back into the terminal below.</li>
          </ol>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="cursor-pointer"
          onClick={onCancel}
        >
          <ArrowLeft aria-hidden />
          Back
        </Button>
      </div>

      <div className="border-border/60 min-h-0 flex-1 overflow-hidden rounded-md border">
        <ClaudeSetupTerminal socket={socket} />
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rendered in the agent pane whenever the credential is not active, so a missing
// or broken token blocks the agent surface rather than failing on the first turn.
/** The gate that walks a candidate from no credential to a live Claude token. */
export function ClaudeConnectPanel({
  credential,
  socket,
  onDisconnected,
}: ClaudeConnectPanelProps) {
  const [isConnecting, setIsConnecting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isActive = credential?.status === AgentCredentialStatus.Active;
  const isReconnect = credential?.status === AgentCredentialStatus.Invalid;

  function handleConnect(): void {
    setIsConnecting(true);
    socket.send({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      requestId: `claude-connect-${Date.now()}`,
      kind: ControlClientFrameKind.ClaudeConnectStart,
      payload: {},
    });
  }

  async function handleDisconnect(): Promise<void> {
    setIsDisconnecting(true);
    setErrorMessage(null);

    const result = await disconnectAgentCredential({
      provider: AgentProviderKind.ClaudeCode,
    });
    setIsDisconnecting(false);

    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    // The at-rest revoke has run; this tells the live daemon to drop the
    // in-memory token so the running sandbox stops using it without a reopen.
    socket.send({
      v: WORKBENCH_PROTOCOL_VERSION,
      channel: WorkbenchChannel.Control,
      requestId: `claude-disconnect-${Date.now()}`,
      kind: ControlClientFrameKind.ClaudeDisconnect,
      payload: {},
    });
    onDisconnected();
  }

  if (isConnecting && !isActive) {
    return (
      <ClaudeSetupStage
        socket={socket}
        onCancel={() => setIsConnecting(false)}
      />
    );
  }

  return (
    <div className="flex h-full items-center justify-center p-6">
      {isActive && credential !== null ? (
        <ClaudeConnectedDetails
          credential={credential}
          isDisconnecting={isDisconnecting}
          errorMessage={errorMessage}
          onDisconnect={() => void handleDisconnect()}
        />
      ) : (
        <ClaudeConnectPrompt isReconnect={isReconnect} onConnect={handleConnect} />
      )}
    </div>
  );
}
