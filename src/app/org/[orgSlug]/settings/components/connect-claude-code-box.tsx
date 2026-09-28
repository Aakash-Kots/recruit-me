import { SettingsBoxHeader } from "@/app/org/[orgSlug]/settings/components/settings-box-header";
import { CopyableCommand } from "@/shared-components/copyable-command";
import { ListBox, ListBoxRow, ListBoxRows } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ConnectClaudeCodeBoxProps = {
  command: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The `claude mcp add` command that connects Claude Code to this workspace, with a line on what it grants. */
export function ConnectClaudeCodeBox({ command }: ConnectClaudeCodeBoxProps) {
  return (
    <ListBox>
      <SettingsBoxHeader
        title="Connect Claude Code"
        description="Gives Claude Code read-only access to this workspace. Run this in your terminal; your browser will ask you to sign in and pick the workspace."
      />
      <ListBoxRows>
        <ListBoxRow>
          <div className="min-w-0 flex-1">
            <CopyableCommand label="Terminal" command={command} />
          </div>
        </ListBoxRow>
      </ListBoxRows>
    </ListBox>
  );
}
