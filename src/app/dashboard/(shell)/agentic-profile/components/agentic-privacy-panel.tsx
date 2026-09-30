"use client";

import { AgenticConsentColumns } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-consent-columns";
import { AgenticDangerZone } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-danger-zone";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { ListBox, ListBoxHeader } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgenticPrivacyPanelProps = {
  onDeleteAll: () => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The Privacy & data tab: what a connected machine shares, and the control that deletes all of it. */
export function AgenticPrivacyPanel({ onDeleteAll }: AgenticPrivacyPanelProps) {
  return (
    <div className="flex flex-col gap-6">
      <ListBox>
        <ListBoxHeader
          variant={ListBoxHeaderVariant.Title}
          title="What's shared"
        />
        <div className="p-4">
          <AgenticConsentColumns />
        </div>
      </ListBox>
      <AgenticDangerZone onDeleteAll={onDeleteAll} />
    </div>
  );
}
