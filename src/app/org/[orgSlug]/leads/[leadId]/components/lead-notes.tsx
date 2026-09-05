"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  addWorkspaceLeadNote,
  editWorkspaceLeadNote,
  removeWorkspaceLeadNote,
} from "@/app/org/[orgSlug]/actions";
import { LEAD_NOTE_MAX_CHARACTERS } from "@/lib/constants/leads";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import type { LeadNoteView } from "@/lib/types/leads";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shadcn-components/dialog";
import { Textarea } from "@/shadcn-components/textarea";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LeadNotesProps = {
  organizationId: string;
  leadId: string;
  notes: LeadNoteView[];
  viewerUserId: string;
};

type NoteRowProps = {
  note: LeadNoteView;
  isAuthor: boolean;
  authorLabel: string;
  isBusy: boolean;
  onSave: (body: string) => void;
  onDelete: () => void;
};

type DeleteNoteDialogProps = {
  note: LeadNoteView | null;
  onCancel: () => void;
  onConfirm: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function NoteRow({
  note,
  isAuthor,
  authorLabel,
  isBusy,
  onSave,
  onDelete,
}: NoteRowProps) {
  const [draft, setDraft] = useState<string | null>(null);

  if (draft !== null) {
    return (
      <li className="flex flex-col gap-2 py-3">
        <Textarea
          value={draft}
          maxLength={LEAD_NOTE_MAX_CHARACTERS}
          aria-label="Edit note"
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={isBusy || draft.trim() === ""}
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
    <li className="flex flex-col gap-1 py-3">
      <p className="text-sm whitespace-pre-wrap">{note.body}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground font-mono text-xs">
          {authorLabel} · {formatCalendarDate(note.createdAt)}
        </span>
        {isAuthor ? (
          <>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={isBusy}
              className="h-6 cursor-pointer px-2 text-xs"
              onClick={() => setDraft(note.body)}
            >
              Edit
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={isBusy}
              className="h-6 cursor-pointer px-2 text-xs"
              onClick={onDelete}
            >
              Delete
            </Button>
          </>
        ) : null}
      </div>
    </li>
  );
}

function DeleteNoteDialog({ note, onCancel, onConfirm }: DeleteNoteDialogProps) {
  return (
    <Dialog open={note !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this note?</DialogTitle>
          <DialogDescription>
            It disappears for everyone in the workspace and cannot be brought
            back.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            className="cursor-pointer"
            onClick={onCancel}
          >
            Cancel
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

/** What the workspace has said about this lead, newest first. */
export function LeadNotes({
  organizationId,
  leadId,
  notes: initialNotes,
  viewerUserId,
}: LeadNotesProps) {
  const router = useRouter();
  const [notes, setNotes] = useState(initialNotes);
  const [draft, setDraft] = useState("");
  const [busyNoteId, setBusyNoteId] = useState<string | null>(null);
  const [noteToDelete, setNoteToDelete] = useState<LeadNoteView | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleAdd() {
    const body = draft.trim();
    if (body === "") return;

    // Rendered under a temporary id and swapped for the row the action returns,
    // so the note is readable before the round trip and real after it.
    const optimisticId = crypto.randomUUID();
    const now = new Date();
    const previousNotes = notes;
    setNotes([
      {
        id: optimisticId,
        body,
        authorUserId: viewerUserId,
        authorName: null,
        createdAt: now,
        updatedAt: now,
      },
      ...notes,
    ]);
    setDraft("");
    setErrorMessage(null);

    const result = await addWorkspaceLeadNote({
      organizationId,
      leadId,
      body,
    });
    if (!result.ok) {
      setNotes(previousNotes);
      setDraft(body);
      setErrorMessage(result.error.message);
      return;
    }

    const saved = result.data;
    setNotes((current) =>
      current.map((note) => (note.id === optimisticId ? saved : note)),
    );
    router.refresh();
  }

  async function handleSaveEdit(note: LeadNoteView, body: string) {
    const trimmed = body.trim();
    if (trimmed === "" || trimmed === note.body) return;

    const previousNotes = notes;
    setNotes(
      notes.map((entry) =>
        entry.id === note.id ? { ...entry, body: trimmed } : entry,
      ),
    );
    setBusyNoteId(note.id);
    setErrorMessage(null);

    const result = await editWorkspaceLeadNote({
      organizationId,
      noteId: note.id,
      body: trimmed,
    });
    setBusyNoteId(null);
    if (!result.ok) {
      setNotes(previousNotes);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  async function handleConfirmDelete() {
    if (noteToDelete === null) return;
    const target = noteToDelete;
    setNoteToDelete(null);
    setErrorMessage(null);

    const previousNotes = notes;
    setNotes(notes.filter((entry) => entry.id !== target.id));

    const result = await removeWorkspaceLeadNote({
      organizationId,
      noteId: target.id,
    });
    if (!result.ok) {
      setNotes(previousNotes);
      setErrorMessage(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <Textarea
        value={draft}
        maxLength={LEAD_NOTE_MAX_CHARACTERS}
        placeholder="Add a note"
        aria-label="Add a note"
        onChange={(event) => setDraft(event.target.value)}
      />
      <Button
        type="button"
        size="sm"
        disabled={draft.trim() === ""}
        className="w-fit cursor-pointer"
        onClick={handleAdd}
      >
        Add note
      </Button>

      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      <ul className="divide-border divide-y">
        {notes.map((note) => (
          <NoteRow
            key={note.id}
            note={note}
            isAuthor={note.authorUserId === viewerUserId}
            authorLabel={
              note.authorUserId === viewerUserId
                ? "You"
                : (note.authorName ?? "Someone no longer in the workspace")
            }
            isBusy={busyNoteId === note.id}
            onSave={(body) => handleSaveEdit(note, body)}
            onDelete={() => setNoteToDelete(note)}
          />
        ))}
      </ul>

      <DeleteNoteDialog
        note={noteToDelete}
        onCancel={() => setNoteToDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
