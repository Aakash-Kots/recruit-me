import { quoteUntrustedText } from "@/lib/helpers/common/quote-untrusted-text";
import type { AiCollaborationDigest, AiCollaborationDigestItem } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DigestList = {
  label: string;
  items: AiCollaborationDigestItem[];
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Item text is model-written from untrusted session data, so it is quoted; the
// keys after it are verified, so they are the only citable part of a line.
/** One digest's goal and lists as prompt lines, each item followed by its keys, empty lists left out. */
export function renderAiCollaborationDigest(digest: AiCollaborationDigest): string[] {
  const lists: DigestList[] = [
    { label: "asks", items: digest.asks },
    { label: "checks", items: digest.checks },
    { label: "overrides", items: digest.overrides },
    { label: "failures", items: digest.failures },
    { label: "injection notes", items: digest.injectionNotes },
  ];
  return [
    `goal ${quoteUntrustedText(digest.goal)}`,
    ...lists.flatMap(({ label, items }) =>
      items.length === 0
        ? []
        : [
            `${label}:`,
            ...items.map(
              (item) =>
                `- ${quoteUntrustedText(item.text)} ${item.citations.map((key) => `[${key}]`).join(" ")}`,
            ),
          ],
    ),
  ];
}
