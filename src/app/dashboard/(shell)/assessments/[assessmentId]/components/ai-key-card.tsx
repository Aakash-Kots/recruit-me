"use client";

import { CheckCircle, Copy, Eye, EyeSlash, Key } from "@phosphor-icons/react";
import { useState } from "react";
import {
  AI_KEY_PROVIDER_LABELS,
  CANDIDATE_AI_KEY_PREFIX,
} from "@/lib/constants/ai-keys";
import type { AiKeyProvider } from "@/lib/enums/ai-keys";
import { buildAiKeyEnvSnippets } from "@/lib/helpers/ai-key/build-ai-key-env-snippets";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import { formatUsd } from "@/lib/helpers/common/format-usd";
import type { CandidateAiKey } from "@/lib/types/ai-keys";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shadcn-components/tabs";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AiKeyCardProps = {
  aiKey: CandidateAiKey;
  workspaceName: string;
  displayTimeZone: string;
};

type CopyableBlockProps = {
  label: string;
  displayedText: string;
  copiedText: string;
};

type ProviderSnippetsProps = {
  provider: AiKeyProvider;
  apiOrigin: string;
  token: string;
  isRevealed: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COPIED_RESET_MS = 2_000;
const MASKED_TOKEN_VISIBLE_CHARACTERS = 4;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The token with everything but its last few characters hidden. */
function maskToken(token: string): string {
  return `${CANDIDATE_AI_KEY_PREFIX}••••••••${token.slice(-MASKED_TOKEN_VISIBLE_CHARACTERS)}`;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The masked text is what renders; the copy button always copies the real one.
/** A labelled code block with a copy button. */
function CopyableBlock({
  label,
  displayedText,
  copiedText,
}: CopyableBlockProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(copiedText);
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_RESET_MS);
  }

  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs">{label}</span>
      <div className="flex items-stretch gap-2">
        <code className="bg-muted flex-1 rounded px-2 py-1 font-mono text-xs break-all whitespace-pre-wrap">
          {displayedText}
        </code>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="shrink-0 cursor-pointer"
          onClick={handleCopy}
          aria-label={copied ? "Copied" : `Copy ${label}`}
        >
          {copied ? <CheckCircle aria-hidden /> : <Copy aria-hidden />}
        </Button>
      </div>
    </div>
  );
}

/** The env blocks that point a provider's tools at the key. */
function ProviderSnippets({
  provider,
  apiOrigin,
  token,
  isRevealed,
}: ProviderSnippetsProps) {
  const snippets = buildAiKeyEnvSnippets({ provider, apiOrigin, token });
  const displayedSnippets = isRevealed
    ? snippets
    : buildAiKeyEnvSnippets({ provider, apiOrigin, token: maskToken(token) });

  return (
    <div className="flex flex-col gap-3">
      {snippets.map((snippet, index) => (
        <CopyableBlock
          key={snippet.label}
          label={snippet.label}
          displayedText={displayedSnippets[index]?.body ?? snippet.body}
          copiedText={snippet.body}
        />
      ))}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The company-paid AI key a candidate copies into their coding tools. */
export function AiKeyCard({
  aiKey,
  workspaceName,
  displayTimeZone,
}: AiKeyCardProps) {
  const [isRevealed, setIsRevealed] = useState(false);
  const [firstProvider] = aiKey.providers;

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="flex items-center gap-2 text-sm font-medium">
            <Key aria-hidden />
            AI key from {workspaceName}
          </h2>
          <p className="text-muted-foreground text-sm text-pretty">
            Use this key for model calls while you work. It stops working at{" "}
            {formatDateTime({
              value: aiKey.expiresAt,
              timeZone: displayTimeZone,
            })}
            , when you submit, or once the budget is spent.
          </p>
          <p className="text-sm">
            {formatUsd(aiKey.spentUsd)} of {formatUsd(aiKey.budgetUsd)} used
          </p>
        </div>

        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <CopyableBlock
              label="Key"
              displayedText={isRevealed ? aiKey.token : maskToken(aiKey.token)}
              copiedText={aiKey.token}
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="shrink-0 cursor-pointer"
            onClick={() => setIsRevealed(!isRevealed)}
            aria-label={isRevealed ? "Hide key" : "Show key"}
          >
            {isRevealed ? <EyeSlash aria-hidden /> : <Eye aria-hidden />}
          </Button>
        </div>

        {firstProvider === undefined ? null : (
          <Tabs defaultValue={firstProvider}>
            <TabsList>
              {aiKey.providers.map((provider) => (
                <TabsTrigger
                  key={provider}
                  value={provider}
                  className="cursor-pointer"
                >
                  {AI_KEY_PROVIDER_LABELS[provider]}
                </TabsTrigger>
              ))}
            </TabsList>
            {aiKey.providers.map((provider) => (
              <TabsContent key={provider} value={provider} className="pt-2">
                <ProviderSnippets
                  provider={provider}
                  apiOrigin={aiKey.apiOrigin}
                  token={aiKey.token}
                  isRevealed={isRevealed}
                />
              </TabsContent>
            ))}
          </Tabs>
        )}
      </CardContent>
    </Card>
  );
}
