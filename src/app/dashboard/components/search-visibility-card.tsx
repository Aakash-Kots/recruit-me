"use client";
import { useState } from "react";
import { MagnifyingGlass, Warning } from "@phosphor-icons/react";
import { updateSearchVisibility } from "@/app/dashboard/actions";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";
import { Label } from "@/shadcn-components/label";
import { Switch } from "@/shadcn-components/switch";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchVisibilityCardProps = {
  isSearchable: boolean;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The candidate's opt-in to appearing in recruiter search. */
export function SearchVisibilityCard({
  isSearchable,
}: SearchVisibilityCardProps) {
  const [isVisible, setIsVisible] = useState(isSearchable);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleVisibilityChanged(nextIsVisible: boolean) {
    // Moved first and rolled back on failure: a switch that waits on a round trip
    // reads as broken, and the only cost of being wrong is one flick back.
    setIsVisible(nextIsVisible);
    setErrorMessage(null);

    const result = await updateSearchVisibility({
      isSearchable: nextIsVisible,
    });
    if (!result.ok) {
      setIsVisible(!nextIsVisible);
      setErrorMessage(result.error.message);
      return;
    }
    setIsVisible(result.data);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <MagnifyingGlass weight="fill" className="text-primary size-4" />
          Search visibility
        </CardTitle>
        <CardDescription>
          Nobody can find you in search until you turn this on.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="search-visibility" className="cursor-pointer text-sm">
            Appear in recruiter search
          </Label>
          <Switch
            id="search-visibility"
            className="cursor-pointer"
            checked={isVisible}
            onCheckedChange={handleVisibilityChanged}
          />
        </div>

        {errorMessage ? (
          <Alert variant="destructive">
            <Warning weight="fill" />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}
