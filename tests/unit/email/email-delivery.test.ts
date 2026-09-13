import { describe, expect, expectTypeOf, test } from "vitest";
import { EmailTransportKind } from "@/lib/enums/email";
import type { EmailDelivery } from "@/lib/types/email";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

// These assertions are enforced by `bun run typecheck`: an unused `@ts-expect-error`
// or a failed `expectTypeOf` is a compile error.
describe("EmailDelivery", () => {
  test("only a Resend delivery with an id and a console delivery without one compile", () => {
    const resendDelivery: EmailDelivery = {
      transportKind: EmailTransportKind.Resend,
      providerMessageId: "msg_123",
    };
    const consoleDelivery: EmailDelivery = {
      transportKind: EmailTransportKind.Console,
      providerMessageId: null,
    };
    // @ts-expect-error A Resend delivery must carry Resend's message id.
    const resendWithoutId: EmailDelivery = {
      transportKind: EmailTransportKind.Resend,
      providerMessageId: null,
    };
    // @ts-expect-error A console delivery has no provider message id.
    const consoleWithId: EmailDelivery = {
      transportKind: EmailTransportKind.Console,
      providerMessageId: "msg_123",
    };

    expect([resendDelivery, consoleDelivery, resendWithoutId, consoleWithId]).toHaveLength(4);
  });

  test("checking transportKind narrows providerMessageId", () => {
    const narrow = (delivery: EmailDelivery) => {
      if (delivery.transportKind === EmailTransportKind.Resend) {
        expectTypeOf(delivery.providerMessageId).toEqualTypeOf<string>();
        return delivery.providerMessageId;
      }
      expectTypeOf(delivery.providerMessageId).toEqualTypeOf<null>();
      return delivery.providerMessageId;
    };

    expect(narrow({ transportKind: EmailTransportKind.Resend, providerMessageId: "msg_123" })).toBe(
      "msg_123",
    );
    expect(narrow({ transportKind: EmailTransportKind.Console, providerMessageId: null })).toBeNull();
  });
});
