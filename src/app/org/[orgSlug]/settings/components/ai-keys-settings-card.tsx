"use client";

import { useState } from "react";
import { Key, Trash, Warning } from "@phosphor-icons/react";
import { removeWorkspaceAiKey, saveWorkspaceAiKey } from "@/app/org/[orgSlug]/actions";
import { SettingsBoxHeader } from "@/app/org/[orgSlug]/settings/components/settings-box-header";
import {
  AI_KEY_PROVIDER_LABELS,
  AI_KEY_PROVIDERS,
  ORGANIZATION_AI_KEY_MAX_CHARACTERS,
} from "@/lib/constants/ai-keys";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import type { AiKeyProvider } from "@/lib/enums/ai-keys";
import { StatusTone } from "@/lib/enums/status";
import type { OrganizationAiKeySummary } from "@/lib/types/ai-keys";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { AlertBanner } from "@/shared-components/alert-banner";
import { ConfirmActionDialog } from "@/shared-components/confirm-action-dialog";
import { ListBox, ListBoxRow, ListBoxRows } from "@/shared-components/list-box";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AiKeysSettingsCardProps = {
  organizationId: string;
  aiKeys: OrganizationAiKeySummary[];
};

type AiKeyRowProps = {
  provider: AiKeyProvider;
  heldKey: OrganizationAiKeySummary | null;
  isEditing: boolean;
  draftKey: string;
  isSaving: boolean;
  onDraftKeyChange: (value: string) => void;
  onEdit: () => void;
  onCancelEdit: () => void;
  onSave: () => void;
  onRemove: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function AiKeyRow({
  provider,
  heldKey,
  isEditing,
  draftKey,
  isSaving,
  onDraftKeyChange,
  onEdit,
  onCancelEdit,
  onSave,
  onRemove,
}: AiKeyRowProps) {
  const label = AI_KEY_PROVIDER_LABELS[provider];

  return (
    <ListBoxRow>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-col">
            <span className="text-sm font-medium">{label}</span>
            <span className="text-muted-foreground font-mono text-xs">
              {heldKey === null ? "No key" : `••••${heldKey.keyHint}`}
            </span>
          </div>
          {isEditing ? null : (
            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="cursor-pointer"
                onClick={onEdit}
              >
                <Key />
                {heldKey === null ? "Add key" : "Replace"}
              </Button>
              {heldKey === null ? null : (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  className="cursor-pointer"
                  onClick={onRemove}
                >
                  <Trash />
                  Remove
                </Button>
              )}
            </div>
          )}
        </div>

        {isEditing ? (
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(event) => {
              event.preventDefault();
              onSave();
            }}
          >
            <Input
              type="password"
              autoComplete="off"
              autoFocus
              aria-label={`${label} API key`}
              placeholder={`Paste a ${label} API key`}
              value={draftKey}
              maxLength={ORGANIZATION_AI_KEY_MAX_CHARACTERS}
              className="font-mono"
              onChange={(event) => onDraftKeyChange(event.target.value)}
            />
            <div className="flex shrink-0 gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="cursor-pointer"
                disabled={isSaving}
                onClick={onCancelEdit}
              >
                Cancel
              </Button>
              <PrimaryCtaButton
                type="submit"
                size="sm"
                className="cursor-pointer"
                disabled={isSaving || draftKey.trim() === ""}
              >
                {isSaving ? "Checking…" : "Save"}
              </PrimaryCtaButton>
            </div>
          </form>
        ) : null}
      </div>
    </ListBoxRow>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Saving waits on the provider checking the key, so it is not optimistic;
// removing is, and rolls back with a toast if the action fails.
/** Adds, replaces and removes the provider keys the workspace pays for candidates' AI with. */
export function AiKeysSettingsCard({ organizationId, aiKeys: serverAiKeys }: AiKeysSettingsCardProps) {
  const { state: aiKeys, commit } = useOptimisticAction(serverAiKeys);
  const [editingProvider, setEditingProvider] = useState<AiKeyProvider | null>(null);
  const [draftKey, setDraftKey] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [providerToRemove, setProviderToRemove] = useState<AiKeyProvider | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function handleEditProvider(provider: AiKeyProvider) {
    setEditingProvider(provider);
    setDraftKey("");
    setErrorMessage(null);
  }

  async function handleSaveProviderKey(provider: AiKeyProvider) {
    setIsSaving(true);
    setErrorMessage(null);

    try {
      const result = await saveWorkspaceAiKey({ organizationId, provider, key: draftKey });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }
      setEditingProvider(null);
      setDraftKey("");
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsSaving(false);
    }
  }

  function handleConfirmRemove(provider: AiKeyProvider) {
    setProviderToRemove(null);
    setErrorMessage(null);
    commit({
      apply: (current) => current.filter((entry) => entry.provider !== provider),
      action: () => removeWorkspaceAiKey({ organizationId, provider }),
    });
  }

  return (
    <ListBox>
      <SettingsBoxHeader
        title="AI keys for candidates"
        description="Role assessments can give candidates a key that spends on these, capped by a budget and dead at the deadline. Your keys never leave our server."
      />

      {errorMessage === null ? null : (
        <div className="border-border border-b px-4 py-3">
          <AlertBanner tone={StatusTone.Red} icon={Warning}>
            {errorMessage}
          </AlertBanner>
        </div>
      )}

      <ListBoxRows>
        {AI_KEY_PROVIDERS.map((provider) => (
          <AiKeyRow
            key={provider}
            provider={provider}
            heldKey={
              aiKeys.find((entry) => entry.provider === provider) ?? null
            }
            isEditing={editingProvider === provider}
            draftKey={draftKey}
            isSaving={isSaving}
            onDraftKeyChange={setDraftKey}
            onEdit={() => handleEditProvider(provider)}
            onCancelEdit={() => setEditingProvider(null)}
            onSave={() => handleSaveProviderKey(provider)}
            onRemove={() => setProviderToRemove(provider)}
          />
        ))}
      </ListBoxRows>

      <ConfirmActionDialog
        isOpen={providerToRemove !== null}
        title={
          providerToRemove === null
            ? ""
            : `Remove the ${AI_KEY_PROVIDER_LABELS[providerToRemove]} key?`
        }
        description="Candidates mid-assessment lose access to this provider at once, and role assessments that give it out stop working for it until a key is added again."
        cancelLabel="Keep it"
        confirmLabel="Remove"
        busyConfirmLabel="Removing…"
        isBusy={false}
        onCancel={() => setProviderToRemove(null)}
        onConfirm={() => {
          if (providerToRemove !== null) handleConfirmRemove(providerToRemove);
        }}
      />
    </ListBox>
  );
}
