"use client";

import { Plugs, Terminal } from "@phosphor-icons/react";
import { useState } from "react";
import { mintHarnessPushToken } from "@/app/dashboard/actions";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import type { HarnessActivity, HarnessConnection } from "@/lib/types/harness";
import { Button } from "@/shadcn-components/button";
import { Card, CardContent } from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OwnHarnessSectionProps = {
  assessmentId: string;
  activity: HarnessActivity;
};

type ConnectionDetailsProps = {
  connection: HarnessConnection;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The raw token and origin are what doc 02 folds into a one-line installer; for
// now the candidate copies them into the hook config by hand.
/** The push token and ingest origin a candidate configures their harness with. */
function ConnectionDetails({ connection }: ConnectionDetailsProps) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground text-xs">Ingest origin</span>
        <code className="bg-muted rounded px-2 py-1 font-mono text-xs break-all">
          {connection.apiOrigin}
        </code>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground text-xs">Push token</span>
        <code className="bg-muted rounded px-2 py-1 font-mono text-xs break-all">
          {connection.pushToken}
        </code>
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Minting is idempotent, so a candidate can generate the token again on a second
// machine without invalidating the first; doc 06 finishes this card.
/** The connect surface for an own-harness assessment: generate a token, watch events arrive. */
export function OwnHarnessSection({
  assessmentId,
  activity,
}: OwnHarnessSectionProps) {
  const [connection, setConnection] = useState<HarnessConnection | null>(null);
  const [isMinting, setIsMinting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleGenerate() {
    setIsMinting(true);
    setErrorMessage(null);
    const result = await mintHarnessPushToken({ assessmentId });
    setIsMinting(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }
    setConnection(result.data);
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-sm font-medium">Connect your harness</h2>
          <p className="text-muted-foreground text-sm text-pretty">
            Work this assessment in your own coding harness. Generate a token,
            add it to the harness hook, and your activity is pushed here as you
            work.
          </p>
        </div>

        {connection === null ? (
          <Button
            type="button"
            className="w-fit cursor-pointer"
            disabled={isMinting}
            onClick={handleGenerate}
          >
            <Plugs aria-hidden />
            {isMinting ? "Generating…" : "Generate connection token"}
          </Button>
        ) : (
          <ConnectionDetails connection={connection} />
        )}

        {errorMessage === null ? null : (
          <span className="text-destructive text-xs">{errorMessage}</span>
        )}

        <div className="text-muted-foreground flex items-center gap-2 text-xs">
          <Terminal aria-hidden />
          {activity.eventCount === 0
            ? "No activity received yet."
            : `${activity.eventCount} events received${
                activity.firstActivityAt === null
                  ? ""
                  : `, first on ${formatCalendarDate(activity.firstActivityAt)}`
              }.`}
        </div>
      </CardContent>
    </Card>
  );
}
