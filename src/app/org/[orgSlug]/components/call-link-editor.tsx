"use client";

import { Plus, Star, Trash, Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  makeCallLinkDefault,
  removeCallLink,
  saveCallLink,
} from "@/app/org/[orgSlug]/actions";
import {
  CALL_LINK_KIND_LABELS,
  CALL_LINK_LABEL_MAX_CHARACTERS,
  CALL_URL_MAX_CHARACTERS,
} from "@/lib/constants/calls";
import { CallLinkKind } from "@/lib/enums/calls";
import type { CallLinkSummary } from "@/lib/types/calls";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";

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
  onSave: (draft: CallLinkDraft) => void;
  onMakeDefault: () => void;
  onDelete: () => void;
};

type DeleteCallLinkDialogProps = {
  callLink: CallLinkSummary | null;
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
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,10rem)]">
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
          <SelectTrigger id={`${idPrefix}-kind`} className="cursor-pointer">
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

  if (draft !== null) {
    return (
      <li className="flex flex-col gap-3 py-3">
        <CallLinkFields
          draft={draft}
          idPrefix={`call-link-${callLink.id}`}
          onChange={setDraft}
        />
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={isBusy || draft.label.trim() === "" || draft.url.trim() === ""}
            className="cursor-pointer"
            onClick={() => {
              onSave(draft);
              setDraft(null);
            }}
          >
            Save
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="cursor-pointer"
            onClick={() => setDraft(null)}
          >
            Cancel
          </Button>
        </div>
      </li>
    );
  }

  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col">
        <span className="flex items-center gap-2 text-sm font-medium">
          {callLink.label}
          {callLink.isDefault ? <Badge variant="secondary">Default</Badge> : null}
        </span>
        <span className="text-muted-foreground truncate font-mono text-xs">
          {CALL_LINK_KIND_LABELS[callLink.kind]} · {callLink.url}
        </span>
      </div>

      <div className="flex items-center gap-2">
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
          variant="ghost"
          disabled={isBusy}
          className="cursor-pointer"
          onClick={onDelete}
        >
          <Trash />
          Delete
        </Button>
      </div>
    </li>
  );
}

function DeleteCallLinkDialog({
  callLink,
  onCancel,
  onConfirm,
}: DeleteCallLinkDialogProps) {
  return (
    <Dialog
      open={callLink !== null}
      onOpenChange={(open) => !open && onCancel()}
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
            Delete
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
  const [linkToDelete, setLinkToDelete] = useState<CallLinkSummary | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSave(callLinkId: string | null, next: CallLinkDraft) {
    setIsBusy(true);
    setErrorMessage(null);

    const result = await saveCallLink({
      organizationId,
      callLinkId,
      label: next.label,
      url: next.url,
      kind: next.kind,
    });
    setIsBusy(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    const saved = result.data;
    setCallLinks([
      ...callLinks.filter((link) => link.id !== saved.id),
      saved,
    ]);
    if (callLinkId === null) setDraft(EMPTY_DRAFT);
    router.refresh();
  }

  async function handleMakeDefault(callLinkId: string) {
    const previousCallLinks = callLinks;
    setCallLinks(
      callLinks.map((link) => ({ ...link, isDefault: link.id === callLinkId })),
    );
    setErrorMessage(null);

    const result = await makeCallLinkDefault({ organizationId, callLinkId });
    if (!result.ok) {
      setCallLinks(previousCallLinks);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  async function handleConfirmDelete() {
    if (!linkToDelete) return;
    const target = linkToDelete;
    setLinkToDelete(null);
    setErrorMessage(null);

    const previousCallLinks = callLinks;
    setCallLinks(callLinks.filter((link) => link.id !== target.id));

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
  }

  const ordered = [...callLinks].sort((left, right) =>
    left.isDefault === right.isDefault
      ? left.label.localeCompare(right.label)
      : Number(right.isDefault) - Number(left.isDefault),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Meeting links</CardTitle>
        <CardDescription>
          The rooms and booking pages this workspace runs calls in. A call
          copies its link when it is booked, so editing one here never moves a
          candidate who already has it.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <CallLinkFields
          draft={draft}
          idPrefix="new-call-link"
          onChange={setDraft}
        />
        <Button
          type="button"
          className="w-fit cursor-pointer"
          disabled={
            isBusy || draft.label.trim() === "" || draft.url.trim() === ""
          }
          onClick={() => handleSave(null, draft)}
        >
          <Plus />
          Save link
        </Button>

        {errorMessage === null ? null : (
          <Alert variant="destructive">
            <Warning />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}

        {ordered.length === 0 ? null : (
          <ul className="divide-border divide-y border-t">
            {ordered.map((callLink) => (
              <CallLinkRow
                key={callLink.id}
                callLink={callLink}
                isBusy={isBusy}
                onSave={(next) => handleSave(callLink.id, next)}
                onMakeDefault={() => handleMakeDefault(callLink.id)}
                onDelete={() => setLinkToDelete(callLink)}
              />
            ))}
          </ul>
        )}
      </CardContent>

      <DeleteCallLinkDialog
        callLink={linkToDelete}
        onCancel={() => setLinkToDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </Card>
  );
}
