import { render } from "@react-email/components";
import { EmailTemplateKind } from "@/lib/enums/email";
import { EmailRenderError } from "@/lib/errors/email";
import type { EmailTemplateInput, RenderedEmail } from "@/lib/types/email";
import { SignInLinkEmail } from "@/server/email/templates/sign-in-link-email";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolvedEmailTemplate = {
  subject: string;
  element: React.ReactElement;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The subject is fixed per kind rather than passed by the caller, so every
// email of a kind reads the same in an inbox regardless of who triggered it.
function resolveEmailTemplate(template: EmailTemplateInput): ResolvedEmailTemplate {
  switch (template.kind) {
    case EmailTemplateKind.SignInLink:
      return {
        subject: "Your recruit-me sign-in link",
        element: <SignInLinkEmail {...template.props} />,
      };
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Render a template into its subject, HTML and plain-text parts. */
export async function renderEmail(template: EmailTemplateInput): Promise<RenderedEmail> {
  try {
    const { subject, element } = resolveEmailTemplate(template);
    const html = await render(element);
    const text = await render(element, { plainText: true });
    return { subject, html, text };
  } catch (error) {
    throw new EmailRenderError(error instanceof Error ? error.message : undefined);
  }
}
