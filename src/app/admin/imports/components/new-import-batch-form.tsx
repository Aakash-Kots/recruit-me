"use client";

import type { FormEvent } from "react";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Info, Warning } from "@phosphor-icons/react";
import { createImportBatchAction } from "@/app/admin/actions";
import {
  GITHUB_IMPORT_BATCH_NOTE_MAX_CHARACTERS,
  GITHUB_IMPORT_RAW_MAX_CHARACTERS,
  GITHUB_LOGIN_PATTERN,
} from "@/lib/constants/github";
import { AppRoute } from "@/lib/enums/routes";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { parseGithubLogins } from "@/lib/helpers/github/parse-github-logins";
import type { ParsedGithubLogins } from "@/lib/types/github";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Badge } from "@/shadcn-components/badge";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";
import { Checkbox } from "@/shadcn-components/checkbox";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { Textarea } from "@/shadcn-components/textarea";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ParsePreviewProps = {
  parsed: ParsedGithubLogins;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The parser deliberately never splits on spaces (a stray sentence would
// otherwise import a stranger), so a pasted space-separated list lands here
// whole. Every piece being a plausible login on its own is what distinguishes
// that mistake from an ordinary unrecognised line.
/** Whether an unrecognised token looks like several logins joined by spaces. */
function looksSpaceSeparated(token: string): boolean {
  const parts = token.trim().split(/\s+/).filter(Boolean);
  return parts.length > 1 && parts.every((part) => GITHUB_LOGIN_PATTERN.test(part));
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ParsePreview({ parsed }: ParsePreviewProps) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge>{pluralize(parsed.logins.length, "login")} recognised</Badge>
        <Badge variant="outline">
          {pluralize(parsed.unrecognized.length, "line")} unrecognised
        </Badge>
        <Badge variant="outline">
          {parsed.duplicateCount} duplicate{parsed.duplicateCount === 1 ? "" : "s"} collapsed
        </Badge>
        <Badge variant="outline">
          {parsed.commentCount} comment{parsed.commentCount === 1 ? "" : "s"} ignored
        </Badge>
      </div>

      {parsed.logins.length === 0 && parsed.unrecognized.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Nothing parsed yet — paste some logins above.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {parsed.logins.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-muted-foreground text-xs font-medium">
                Will import
              </span>
              <ul className="max-h-40 overflow-y-auto font-mono text-sm">
                {parsed.logins.map((login) => (
                  <li key={login}>{login}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {parsed.unrecognized.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-muted-foreground text-xs font-medium">
                Will be recorded as failed
              </span>
              <ul className="max-h-40 overflow-y-auto text-sm">
                {parsed.unrecognized.map((token) => (
                  <li key={token} className="flex flex-col">
                    <span className="font-mono">{token}</span>
                    {looksSpaceSeparated(token) ? (
                      <span className="text-muted-foreground flex items-center gap-1 text-xs">
                        <Info className="size-3" />
                        looks space-separated — use commas or new lines
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Paste-and-preview form that opens a new admin import batch. */
export function NewImportBatchForm() {
  const router = useRouter();
  const [rawLogins, setRawLogins] = useState("");
  const [note, setNote] = useState("");
  const [isSearchableOnImport, setIsSearchableOnImport] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const parsed = useMemo(() => parseGithubLogins(rawLogins), [rawLogins]);
  const canSubmit = parsed.logins.length > 0 && !isSubmitting;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    const result = await createImportBatchAction({
      rawLogins,
      note: note.trim() === "" ? null : note.trim(),
      isSearchableOnImport,
    });

    if (!result.ok) {
      setIsSubmitting(false);
      setErrorMessage(result.error.message);
      return;
    }

    router.push(`${AppRoute.AdminImports}/${result.data.batchId}`);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <Card>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="import-raw-logins">GitHub logins</Label>
            <Textarea
              id="import-raw-logins"
              value={rawLogins}
              onChange={(event) => setRawLogins(event.target.value)}
              maxLength={GITHUB_IMPORT_RAW_MAX_CHARACTERS}
              placeholder={"octocat\nhttps://github.com/torvalds\n@ada, grace"}
              className="min-h-40 font-mono"
            />
          </div>

          <ParsePreview parsed={parsed} />

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="import-note">Note (optional)</Label>
            <Input
              id="import-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={GITHUB_IMPORT_BATCH_NOTE_MAX_CHARACTERS}
              placeholder="Where this list came from"
            />
          </div>

          <div className="flex flex-col gap-2 rounded-lg border p-4">
            <div className="flex items-start gap-3">
              <Checkbox
                id="import-searchable"
                className="cursor-pointer"
                checked={isSearchableOnImport}
                onCheckedChange={(checked) =>
                  setIsSearchableOnImport(checked === true)
                }
              />
              <div className="flex flex-col gap-1">
                <Label htmlFor="import-searchable" className="cursor-pointer">
                  Make these profiles searchable
                </Label>
                <span className="text-muted-foreground text-sm">
                  These are people who never signed up. Leave this off unless
                  recruiters should be able to find them immediately —
                  otherwise the profiles are created hidden, exactly as if the
                  candidate had opted out.
                </span>
              </div>
            </div>

            {isSearchableOnImport ? (
              <Alert variant="destructive">
                <Warning />
                <AlertDescription>
                  This publishes every imported profile to recruiter search
                  right away, even though none of these people agreed to
                  appear.
                </AlertDescription>
              </Alert>
            ) : null}
          </div>

          {errorMessage === null ? null : (
            <Alert variant="destructive">
              <Warning />
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}

          <Button type="submit" className="w-fit cursor-pointer" disabled={!canSubmit}>
            {isSubmitting
              ? "Creating batch…"
              : `Import ${pluralize(parsed.logins.length, "login")}`}
          </Button>
        </CardContent>
      </Card>
    </form>
  );
}
