"use client";

import { useState } from "react";
import {
  addWorkspaceRoleCandidateNote,
  editWorkspaceRoleCandidateNote,
  removeWorkspaceRoleCandidateNote,
} from "@/app/org/[orgSlug]/actions";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { ROLE_CANDIDATE_NOTE_MAX_CHARACTERS } from "@/lib/constants/role-candidates";
import { cn } from "@/lib/helpers/common/cn";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import type { RoleCandidateNoteView } from "@/lib/types/role-candidates";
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
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleCandidateNotesProps = {
  organizationId: string;
  roleCandidateId: string;
  notes: RoleCandidateNoteView[];
  viewerUserId: string;
};

type NoteRowProps = {
  note: RoleCandidateNoteView;
  isAuthor: boolean;
  authorLabel: string;
  /** Whether the note on screen is still waiting for the server to confirm it. */
  isPending: boolean;
  onSave: (body: string) => void;
  onDelete: () => void;
};

type DeleteNoteDialogProps = {
  note: RoleCandidateNoteView | null;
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
  isPending,
  onSave,
  onDelete,
}: NoteRowProps) {
  const [draft, setDraft] = useState<string | null>(null);

  if (draft !== null) {
    return (
      <li className="flex flex-col gap-2 py-3">
        <Textarea
          value={draft}
          maxLength={ROLE_CANDIDATE_NOTE_MAX_CHARACTERS}
          aria-label="Edit note"
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="flex items-center gap-2">
          <PrimaryCtaButton
            type="button"
            size="sm"
            disabled={draft.trim() === ""}
            className="cursor-pointer"
            onClick={() => {
              onSave(draft);
              setDraft(null);
            }}
          >
            Save
          </PrimaryCtaButton>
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
    <li
      aria-busy={isPending}
      className={cn("flex flex-col gap-1 py-3 transition-opacity", isPending && "opacity-60")}
    >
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
              className="h-6 cursor-pointer px-2 text-xs"
              onClick={() => setDraft(note.body)}
            >
              Edit
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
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

/** What the workspace has said about this role candidate, newest first. */
export function RoleCandidateNotes({
  organizationId,
  roleCandidateId,
  notes: serverNotes,
  viewerUserId,
}: RoleCandidateNotesProps) {
  const { state: notes, commit } = useOptimisticAction(serverNotes);
  const [draft, setDraft] = useState("");
  const [noteToDelete, setNoteToDelete] = useState<RoleCandidateNoteView | null>(null);
  // A note absent from the server's list, or with a different body there, is still being confirmed.
  const serverNoteBodies = new Map(serverNotes.map((note) => [note.id, note.body]));

  function handleAdd() {
    const body = draft.trim();
    if (body === "") return;

    // Rendered under a temporary id until the refreshed notes bring the saved row.
    const now = new Date();
    const optimisticNote: RoleCandidateNoteView = {
      id: crypto.randomUUID(),
      body,
      authorUserId: viewerUserId,
      authorName: null,
      createdAt: now,
      updatedAt: now,
    };
    setDraft("");

    commit({
      apply: (current) => [optimisticNote, ...current],
      action: () => addWorkspaceRoleCandidateNote({ organizationId, roleCandidateId, body }),
      onError: () => setDraft((current) => (current === "" ? body : current)),
    });
  }

  function handleSaveEdit(note: RoleCandidateNoteView, body: string) {
    const trimmed = body.trim();
    if (trimmed === "" || trimmed === note.body) return;

    commit({
      apply: (current) =>
        current.map((entry) =>
          entry.id === note.id ? { ...entry, body: trimmed } : entry,
        ),
      action: () =>
        editWorkspaceRoleCandidateNote({
          organizationId,
          noteId: note.id,
          body: trimmed,
        }),
    });
  }

  function handleConfirmDelete() {
    if (noteToDelete === null) return;
    const target = noteToDelete;
    setNoteToDelete(null);

    commit({
      apply: (current) => current.filter((entry) => entry.id !== target.id),
      action: () =>
        removeWorkspaceRoleCandidateNote({
          organizationId,
          noteId: target.id,
        }),
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <Textarea
        value={draft}
        maxLength={ROLE_CANDIDATE_NOTE_MAX_CHARACTERS}
        placeholder="Add a note"
        aria-label="Add a note"
        onChange={(event) => setDraft(event.target.value)}
      />
      <PrimaryCtaButton
        type="button"
        size="sm"
        disabled={draft.trim() === ""}
        className="w-fit cursor-pointer"
        onClick={handleAdd}
      >
        Add note
      </PrimaryCtaButton>

      <ul className="divide-border divide-y">
        {notes.map((note) => (
          <NoteRow
            key={note.id}
            note={note}
            // A note the server has not saved yet has no id to edit or delete by.
            isAuthor={
              note.authorUserId === viewerUserId && serverNoteBodies.has(note.id)
            }
            authorLabel={
              note.authorUserId === viewerUserId
                ? "You"
                : (note.authorName ?? "Someone no longer in the workspace")
            }
            isPending={serverNoteBodies.get(note.id) !== note.body}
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
