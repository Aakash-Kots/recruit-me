import { SEARCH_TERMINAL_COMMAND_EXAMPLES } from "@/lib/constants/search-terminal";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The aside that teaches the commands the query bar accepts. */
export function SearchCommandsBox() {
  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
        <h2 className="text-sm font-semibold">Type a command</h2>
        <span className="text-muted-foreground text-xs">in the search box</span>
      </ListBoxHeader>
      <ListBoxRows>
        {SEARCH_TERMINAL_COMMAND_EXAMPLES.map((command) => (
          <ListBoxRow key={command.example}>
            <code className="bg-muted shrink-0 rounded-sm px-1.5 py-0.5 font-mono text-xs">
              {command.example}
            </code>
            <span className="text-muted-foreground text-sm">
              {command.description}
            </span>
          </ListBoxRow>
        ))}
      </ListBoxRows>
    </ListBox>
  );
}
