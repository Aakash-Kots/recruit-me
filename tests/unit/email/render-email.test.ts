import { describe, expect, test } from "vitest";
import { EmailTemplateKind } from "@/lib/enums/email";
import { renderEmail } from "@/server/services/email/render-email";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("renderEmail", () => {
  test("renders the sign-in-link template's subject, HTML and text", async () => {
    const rendered = await renderEmail({
      kind: EmailTemplateKind.SignInLink,
      props: { signInUrl: "https://recruit-me.example/login", expiresInMinutes: 15 },
    });

    expect(rendered.subject).toBe("Your recruit-me sign-in link");
    expect(rendered.html).toContain('href="https://recruit-me.example/login"');
    expect(rendered.html).toContain(
      "You received this because an account on recruit-me uses this address.",
    );

    expect(rendered.text).toContain("https://recruit-me.example/login");
    expect(rendered.text).toContain("expires in 15 minutes");
    expect(rendered.text).not.toContain("<");
  });

  test("escapes an ampersand and quote in the sign-in URL attribute", async () => {
    const rendered = await renderEmail({
      kind: EmailTemplateKind.SignInLink,
      props: {
        signInUrl: 'https://recruit-me.example/login?a=1&b="2"',
        expiresInMinutes: 15,
      },
    });

    expect(rendered.html).toContain("a=1&amp;b=&quot;2&quot;");
  });
});
