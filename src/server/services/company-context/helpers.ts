import TurndownService from "turndown";
import { COMPANY_DOCUMENT_MARKDOWN_MAX_CHARACTERS } from "@/lib/constants/company-context";
import { CompanyDocumentUnreadableError } from "@/lib/errors/company-context";
import type { NormalizedMarkdown } from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BYTE_ORDER_MARK = /^﻿/;
const EXCESS_BLANK_LINES = /\n{3,}/g;

// Tables stay as raw HTML blocks: plain turndown flattens them to text, and comp
// bands and PRD matrices must keep their structure for fact extraction.
const htmlToMarkdown = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
})
  .remove(["script", "style", "noscript", "iframe"])
  .keep(["table", "thead", "tbody", "tr", "th", "td"]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Convert an HTML document or fragment to markdown. */
export function convertHtmlToMarkdown(html: string): string {
  return htmlToMarkdown.turndown(html);
}

/** Clean and bound markdown from any path; nothing left after cleaning means unreadable. */
export function finalizeNormalizedMarkdown(raw: string): NormalizedMarkdown {
  const cleaned = raw
    .replace(BYTE_ORDER_MARK, "")
    .replace(/\r\n?/g, "\n")
    .replace(EXCESS_BLANK_LINES, "\n\n")
    .trim();
  if (cleaned.length === 0) throw new CompanyDocumentUnreadableError();

  const isTruncated = cleaned.length > COMPANY_DOCUMENT_MARKDOWN_MAX_CHARACTERS;
  const markdown = isTruncated
    ? cleaned.slice(0, COMPANY_DOCUMENT_MARKDOWN_MAX_CHARACTERS)
    : cleaned;
  return { markdown, isTruncated, characterCount: markdown.length };
}
