"use client";

import { LinkSimple, Plus, Star, Trash, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  makeCallLinkDefault,
  removeCallLink,
  saveCallLink,
} from "@/app/org/[orgSlug]/actions";
import { SettingsBoxHeader } from "@/app/org/[orgSlug]/settings/components/settings-box-header";
import {
  CALL_LINK_KIND_LABELS,
  CALL_LINK_LABEL_MAX_CHARACTERS,
  CALL_URL_MAX_CHARACTERS,
} from "@/lib/constants/calls";
import { ACTION_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/errors";
import { CallLinkKind } from "@/lib/enums/calls";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { StatusTone } from "@/lib/enums/status";
import { orderCallLinks } from "@/lib/helpers/calls/order-call-links";
import type { CallLinkSummary } from "@/lib/types/calls";
import { Button } from "@/shadcn-components/button";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
import { AlertBanner } from "@/shared-components/alert-banner";
import { EmptyState } from "@/shared-components/empty-state";
import { ListBox, ListBoxRow, ListBoxRows } from "@/shared-components/list-box";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CallLinkEditorProps = {
  organizationId: string;
  callLinks: CallLinkSummary[];
};

/** What both the add form and an inline edit are filling in. */
type CallLinkDraft = {
  label: string;
  url: string;
  kind: CallLinkKind;
};

type CallLinkFieldsProps = {
  draft: CallLinkDraft;
  idPrefix: string;
  onChange: (draft: CallLinkDraft) => void;
};

type CallLinkRowProps = {
  callLink: CallLinkSummary;
  isBusy: boolean;
  /** Resolves true once the link is saved, so the row knows whether to close. */
  onSave: (draft: CallLinkDraft) => Promise<boolean>;
  onMakeDefault: () => void;
  onDelete: () => void;
};

type DeleteCallLinkDialogProps = {
  callLink: CallLinkSummary | null;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_DRAFT: CallLinkDraft = {
  label: "",
  url: "",
  kind: CallLinkKind.Zoom,
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CallLinkFields({ draft, idPrefix, onChange }: CallLinkFieldsProps) {
  return (
    <div className="grid w-full max-w-2xl gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,10rem)]">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idPrefix}-label`}>Name</Label>
        <Input
          id={`${idPrefix}-label`}
          value={draft.label}
          maxLength={CALL_LINK_LABEL_MAX_CHARACTERS}
          placeholder="Founder Zoom"
          onChange={(event) =>
            onChange({ ...draft, label: event.target.value })
          }
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idPrefix}-url`}>Link</Label>
        <Input
          id={`${idPrefix}-url`}
          value={draft.url}
          maxLength={CALL_URL_MAX_CHARACTERS}
          placeholder="https://…"
          className="font-mono"
          onChange={(event) => onChange({ ...draft, url: event.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idPrefix}-kind`}>Service</Label>
        <Select
          value={draft.kind}
          onValueChange={(value) =>
            onChange({ ...draft, kind: value as CallLinkKind })
          }
        >
          <SelectTrigger
            id={`${idPrefix}-kind`}
            className="w-full cursor-pointer"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.values(CallLinkKind).map((option) => (
              <SelectItem
                key={option}
                value={option}
                className="cursor-pointer"
              >
                {CALL_LINK_KIND_LABELS[option]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}

function CallLinkRow({
  callLink,
  isBusy,
  onSave,
  onMakeDefault,
  onDelete,
}: CallLinkRowProps) {
  const [draft, setDraft] = useState<CallLinkDraft | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // The row stays in edit mode until the save succeeds, so a rejected link
  // keeps what was typed.
  async function handleSaveEditedCallLink(next: CallLinkDraft) {
    setIsSaving(true);
    const isSaved = await onSave(next);
    setIsSaving(false);
    if (isSaved) setDraft(null);
  }

  if (draft !== null) {
    return (
      <ListBoxRow>
        <div className="flex w-full flex-col gap-3">
          <CallLinkFields
            draft={draft}
            idPrefix={`call-link-${callLink.id}`}
            onChange={setDraft}
          />
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={
                isBusy || draft.label.trim() === "" || draft.url.trim() === ""
              }
              className="cursor-pointer"
              onClick={() => handleSaveEditedCallLink(draft)}
            >
              {isSaving ? "Saving…" : "Save"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={isSaving}
              className="cursor-pointer"
              onClick={() => setDraft(null)}
            >
              Cancel
            </Button>
          </div>
        </div>
      </ListBoxRow>
    );
  }

  return (
    <ListBoxRow>
      <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="flex items-center gap-2 text-sm font-medium">
            {callLink.label}
            {callLink.isDefault ? (
              <StatusLabel tone={StatusTone.Gray} label="Default" />
            ) : null}
          </span>
          <span className="text-muted-foreground truncate font-mono text-xs">
            {CALL_LINK_KIND_LABELS[callLink.kind]} · {callLink.url}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {callLink.isDefault ? null : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={isBusy}
              className="cursor-pointer"
              onClick={onMakeDefault}
            >
              <Star />
              Make default
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={isBusy}
            className="cursor-pointer"
            onClick={() =>
              setDraft({
                label: callLink.label,
                url: callLink.url,
                kind: callLink.kind,
              })
            }
          >
            Edit
          </Button>
          <Button
            type="button"
            size="sm"
            variant="danger"
            disabled={isBusy}
            className="cursor-pointer"
            onClick={onDelete}
          >
            <Trash />
            Delete
          </Button>
        </div>
      </div>
    </ListBoxRow>
  );
}

function DeleteCallLinkDialog({
  callLink,
  isDeleting,
  onCancel,
  onConfirm,
}: DeleteCallLinkDialogProps) {
  return (
    <Dialog
      open={callLink !== null}
      onOpenChange={(open) => !open && !isDeleting && onCancel()}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Forget this link?</DialogTitle>
          <DialogDescription>
            Calls already booked on it keep the URL they were sent with, so
            nobody loses a meeting. New calls just will not offer it.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            disabled={isDeleting}
            className="cursor-pointer"
            onClick={onCancel}
          >
            Keep it
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={isDeleting}
            className="cursor-pointer"
            onClick={onConfirm}
          >
            {isDeleting ? "Deleting…" : "Delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The links a workspace reuses, not the calls themselves: a call copies the URL
// when it is booked, so rewriting one here never moves a candidate.
/** Saves, edits, promotes, and forgets the workspace's meeting links. */
export function CallLinkEditor({
  organizationId,
  callLinks: initialCallLinks,
}: CallLinkEditorProps) {
  const router = useRouter();
  const [callLinks, setCallLinks] = useState(initialCallLinks);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [linkToDelete, setLinkToDelete] = useState<CallLinkSummary | null>(
    null,
  );
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Every action below catches as well as checks `ok`: a dropped connection
  // rejects instead of returning a failed result.
  async function handleSaveCallLink(
    callLinkId: string | null,
    next: CallLinkDraft,
  ): Promise<boolean> {
    setIsBusy(true);
    setErrorMessage(null);

    try {
      const result = await saveCallLink({
        organizationId,
        callLinkId,
        label: next.label,
        url: next.url,
        kind: next.kind,
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return false;
      }

      const saved = result.data;
      setCallLinks((current) => [
        ...current.filter((link) => link.id !== saved.id),
        saved,
      ]);
      if (callLinkId === null) setDraft(EMPTY_DRAFT);
      router.refresh();
      return true;
    } catch {
      setErrorMessage(ACTION_FALLBACK_ERROR_MESSAGE);
      return false;
    } finally {
      setIsBusy(false);
    }
  }

  async function handleMakeCallLinkDefault(callLinkId: string) {
    const previousCallLinks = callLinks;
    setCallLinks(
      callLinks.map((link) => ({ ...link, isDefault: link.id === callLinkId })),
    );
    setIsBusy(true);
    setErrorMessage(null);

    try {
      const result = await makeCallLinkDefault({ organizationId, callLinkId });
      if (!result.ok) {
        setCallLinks(previousCallLinks);
        setErrorMessage(result.error.message);
        return;
      }
      router.refresh();
    } catch {
      setCallLinks(previousCallLinks);
      setErrorMessage(ACTION_FALLBACK_ERROR_MESSAGE);
    } finally {
      setIsBusy(false);
    }
  }

  async function handleConfirmDeleteCallLink() {
    if (!linkToDelete) return;
    const target = linkToDelete;
    const previousCallLinks = callLinks;
    setCallLinks(callLinks.filter((link) => link.id !== target.id));
    setIsBusy(true);
    setErrorMessage(null);

    try {
      const result = await removeCallLink({
        organizationId,
        callLinkId: target.id,
      });
      if (!result.ok) {
        setCallLinks(previousCallLinks);
        setErrorMessage(result.error.message);
        return;
      }
      router.refresh();
    } catch {
      setCallLinks(previousCallLinks);
      setErrorMessage(ACTION_FALLBACK_ERROR_MESSAGE);
    } finally {
      setIsBusy(false);
      setLinkToDelete(null);
    }
  }

  const orderedCallLinks = orderCallLinks(callLinks);

  return (
    <ListBox>
      <SettingsBoxHeader
        title="Meeting links"
        description="The rooms and booking pages this workspace runs calls in. A call copies its link when it is booked, so editing one here never moves a candidate who already has it."
      />

      <div className="border-border flex flex-col gap-3 border-b px-4 py-4">
        <CallLinkFields
          draft={draft}
          idPrefix="new-call-link"
          onChange={setDraft}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-fit cursor-pointer"
          disabled={
            isBusy || draft.label.trim() === "" || draft.url.trim() === ""
          }
          onClick={() => handleSaveCallLink(null, draft)}
        >
          <Plus />
          Save link
        </Button>

        {errorMessage === null ? null : (
          <AlertBanner tone={StatusTone.Red} icon={Warning}>
            {errorMessage}
          </AlertBanner>
        )}
      </div>

      {orderedCallLinks.length === 0 ? (
        <EmptyState
          icon={LinkSimple}
          title="No meeting links saved"
          description="Add a room or booking page above to offer it when scheduling calls."
          placement={EmptyStatePlacement.InBox}
        />
      ) : (
        <ListBoxRows>
          {orderedCallLinks.map((callLink) => (
            <CallLinkRow
              key={callLink.id}
              callLink={callLink}
              isBusy={isBusy}
              onSave={(next) => handleSaveCallLink(callLink.id, next)}
              onMakeDefault={() => handleMakeCallLinkDefault(callLink.id)}
              onDelete={() => setLinkToDelete(callLink)}
            />
          ))}
        </ListBoxRows>
      )}

      <DeleteCallLinkDialog
        callLink={linkToDelete}
        isDeleting={isBusy}
        onCancel={() => setLinkToDelete(null)}
        onConfirm={handleConfirmDeleteCallLink}
      />
    </ListBox>
  );
}
