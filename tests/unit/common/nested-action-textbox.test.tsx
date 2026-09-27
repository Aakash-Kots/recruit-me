import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import {
  NestedActionMode,
  NestedActionSubmitKey,
} from "@/lib/enums/nested-action-textbox";
import { NestedActionTextbox } from "@/shared-components/nested-action-textbox";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type NestedActionTextboxProps = Parameters<typeof NestedActionTextbox>[0];

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The boolean attribute itself, never the `disabled:` class prefix every button carries. */
const DISABLED_ATTRIBUTE = /\sdisabled(?:=""|[\s>])/;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The open tag of the one control carrying this accessible name; throws when nothing matches. */
function elementWithAriaLabel(markup: string, ariaLabel: string): string {
  const element = new RegExp(`<[a-z]+[^>]*aria-label="${ariaLabel}"[^>]*>`).exec(
    markup,
  )?.[0];
  if (!element) throw new Error(`No element labelled "${ariaLabel}"`);
  return element;
}

/** The bare box in Send mode, with every slot empty unless a test fills one. */
function renderTextbox(overrides: Partial<NestedActionTextboxProps> = {}): string {
  return renderToStaticMarkup(
    <NestedActionTextbox
      placeholder="Ask Copilot…"
      value=""
      onChange={() => undefined}
      textareaRef={{ current: null }}
      submitKey={NestedActionSubmitKey.Enter}
      action={{
        mode: NestedActionMode.Send,
        label: "Send message",
        canSend: false,
        onSend: () => undefined,
      }}
      maxLength={null}
      maxHeight={null}
      isDisabled={false}
      isHeldOpen={false}
      cargoSlot={null}
      {...overrides}
    />,
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("NestedActionTextbox", () => {
  test("keeps Send out of reach until the caller says the draft can go", () => {
    expect(elementWithAriaLabel(renderTextbox(), "Send message")).toMatch(
      DISABLED_ATTRIBUTE,
    );
    const ready = renderTextbox({
      value: "Who applied this week?",
      action: {
        mode: NestedActionMode.Send,
        label: "Send message",
        canSend: true,
        onSend: () => undefined,
      },
    });
    expect(elementWithAriaLabel(ready, "Send message")).not.toMatch(
      DISABLED_ATTRIBUTE,
    );
  });

  test("disables Send while the box is disabled, whatever the caller's verdict", () => {
    const markup = renderTextbox({
      isDisabled: true,
      action: {
        mode: NestedActionMode.Send,
        label: "Send message",
        canSend: true,
        onSend: () => undefined,
      },
    });

    expect(elementWithAriaLabel(markup, "Send message")).toMatch(
      DISABLED_ATTRIBUTE,
    );
  });

  test("swaps Send for an enabled Stop and drops the shortcut hint", () => {
    const markup = renderTextbox({
      action: {
        mode: NestedActionMode.Stop,
        label: "Stop answering",
        onStop: () => undefined,
      },
    });

    expect(elementWithAriaLabel(markup, "Stop answering")).not.toMatch(
      DISABLED_ATTRIBUTE,
    );
    expect(markup).not.toContain('aria-label="Send message"');
    expect(markup).not.toContain(" to ");
  });

  test("folds the action row away when nothing is holding it open", () => {
    expect(renderTextbox()).toContain("max-h-0");
  });

  test("holds the action row open for a draft, a hold, or cargo", () => {
    const opened = [
      renderTextbox({ value: "a" }),
      renderTextbox({ isHeldOpen: true }),
      renderTextbox({ cargoSlot: <span>Priya Shah</span> }),
    ];

    for (const markup of opened) expect(markup).not.toContain("max-h-0");
    expect(opened[2]).toContain("Priya Shah");
  });

  test("teaches the shortcut in the caller's own verb", () => {
    expect(renderTextbox()).toContain("↵ to send message");
    // Server render assumes a Mac until the mount effect reads the platform.
    expect(renderTextbox({ submitKey: NestedActionSubmitKey.ModEnter })).toContain(
      "⌘↵ to send message",
    );
  });

  test("keeps the hint until the draft nears the cap, then shows the count", () => {
    const farFromCap = renderTextbox({ maxLength: 500 });
    expect(farFromCap).toContain("to send message");
    expect(farFromCap).not.toContain("0/500");

    const nearCap = renderTextbox({ maxLength: 50 });
    expect(nearCap).toContain("0/50");
    expect(nearCap).not.toContain("to send message");
  });

  test("marks the count destructive once the draft reaches the cap", () => {
    expect(renderTextbox({ value: "abc", maxLength: 3 })).toContain(
      "text-destructive",
    );
  });
});
