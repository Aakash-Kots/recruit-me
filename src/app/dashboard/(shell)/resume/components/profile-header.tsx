"use client";
import { useState } from "react";
import {
  Briefcase,
  Check,
  MapPin,
  PencilSimple,
  X,
} from "@phosphor-icons/react";
import { updateCandidateProfileDetails } from "@/app/dashboard/actions";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import type { CandidateProfileDetails } from "@/lib/types/candidate-profile";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent, CardTitle } from "@/shadcn-components/card";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProfileHeaderProps = {
  name: string;
  email: string;
  details: CandidateProfileDetails;
};

type ProfileHeaderViewProps = {
  name: string;
  email: string;
  details: CandidateProfileDetails;
  onEdit: () => void;
};

type ProfileHeaderEditProps = {
  details: CandidateProfileDetails;
  onSave: (next: CandidateProfileDetails) => void;
  onCancel: () => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Empty inputs mean "not set" rather than an empty string, matching how the
// columns and the search read side treat a blank field.
/** Collapse a text input to its trimmed value, or null when nothing was typed. */
function toNullableText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ProfileHeaderView({
  name,
  email,
  details,
  onEdit,
}: ProfileHeaderViewProps) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-0.5">
          <CardTitle className="text-xl">{name}</CardTitle>
          <p className="text-muted-foreground font-mono text-sm">{email}</p>
        </div>

        {details.headline ? (
          <p className="text-sm font-medium">{details.headline}</p>
        ) : (
          <p className="text-muted-foreground text-sm italic">
            Add a headline so recruiters see your focus first.
          </p>
        )}

        <div className="text-muted-foreground flex flex-wrap items-center gap-4 text-sm">
          {details.location ? (
            <span className="flex items-center gap-1.5">
              <MapPin weight="fill" className="size-4" />
              {details.location}
            </span>
          ) : null}
          {details.yearsExperience !== null ? (
            <span className="flex items-center gap-1.5">
              <Briefcase weight="fill" className="size-4" />
              {details.yearsExperience} year
              {details.yearsExperience === 1 ? "" : "s"} experience
            </span>
          ) : null}
        </div>
      </div>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="cursor-pointer"
        onClick={onEdit}
      >
        <PencilSimple />
        Edit
      </Button>
    </div>
  );
}

function ProfileHeaderEdit({
  details,
  onSave,
  onCancel,
}: ProfileHeaderEditProps) {
  const [headline, setHeadline] = useState(details.headline ?? "");
  const [location, setLocation] = useState(details.location ?? "");
  const [yearsExperience, setYearsExperience] = useState(
    details.yearsExperience === null ? "" : String(details.yearsExperience),
  );

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmedYears = yearsExperience.trim();
    onSave({
      headline: toNullableText(headline),
      location: toNullableText(location),
      yearsExperience: trimmedYears === "" ? null : Number(trimmedYears),
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="profile-headline">Headline</Label>
        <Input
          id="profile-headline"
          value={headline}
          maxLength={120}
          placeholder="Senior backend engineer, distributed systems"
          onChange={(event) => setHeadline(event.target.value)}
        />
      </div>

      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex flex-1 flex-col gap-1.5">
          <Label htmlFor="profile-location">Location</Label>
          <Input
            id="profile-location"
            value={location}
            maxLength={120}
            placeholder="Berlin, Germany"
            onChange={(event) => setLocation(event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5 sm:w-40">
          <Label htmlFor="profile-years">Years of experience</Label>
          <Input
            id="profile-years"
            type="number"
            min={0}
            max={80}
            value={yearsExperience}
            placeholder="6"
            onChange={(event) => setYearsExperience(event.target.value)}
          />
        </div>
      </div>

      <div className="flex items-center gap-2">
        <PrimaryCtaButton type="submit" size="sm" className="cursor-pointer">
          <Check />
          Save
        </PrimaryCtaButton>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="cursor-pointer"
          onClick={onCancel}
        >
          <X />
          Cancel
        </Button>
      </div>
    </form>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Identity block with inline editors for the three hand-entered fields. */
export function ProfileHeader({ name, email, details }: ProfileHeaderProps) {
  const { state: currentDetails, commit } = useOptimisticAction(details);
  // The values the open editor starts from, or null while it is closed.
  const [draft, setDraft] = useState<CandidateProfileDetails | null>(null);

  function handleSave(next: CandidateProfileDetails) {
    // Closed and shown as saved at once; a failure rolls back and reopens the
    // editor with what was typed.
    setDraft(null);
    commit({
      apply: () => next,
      action: () => updateCandidateProfileDetails(next),
      onError: () => setDraft(next),
    });
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 pt-6">
        {draft === null ? (
          <ProfileHeaderView
            name={name}
            email={email}
            details={currentDetails}
            onEdit={() => setDraft(currentDetails)}
          />
        ) : (
          <ProfileHeaderEdit
            details={draft}
            onSave={handleSave}
            onCancel={() => setDraft(null)}
          />
        )}
      </CardContent>
    </Card>
  );
}
