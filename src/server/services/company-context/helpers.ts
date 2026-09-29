import { Readability } from "@mozilla/readability";
import { DOMParser, parseHTML } from "linkedom";
import TurndownService from "turndown";
import {
  COMPANY_DOCUMENT_MARKDOWN_MAX_CHARACTERS,
  URL_SOURCE_MIN_TEXT_CHARS,
} from "@/lib/constants/company-context";
import { CompanyDocumentUnreadableError } from "@/lib/errors/company-context";
import type {
  HtmlPageFacts,
  NormalizedMarkdown,
  ParsedSitemap,
  ReadableHtml,
  SitemapEntry,
} from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DecodeFetchedPageInput = {
  bytes: Uint8Array;
  /** From the Content-Type header; wins over anything the page declares. */
  headerCharset: string | null;
};

type ReadHtmlInput = {
  html: string;
  /** Where the page was finally served from, after redirects. */
  finalUrl: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BYTE_ORDER_MARK = /^﻿/;
const EXCESS_BLANK_LINES = /\n{3,}/g;
const WHITESPACE_RUNS = /\s+/g;

/** How much of a page is searched for a <meta charset>, as the HTML spec's prescan does. */
const META_CHARSET_PRESCAN_BYTES = 1_024;
const META_CHARSET = /<meta[^>]+charset\s*=\s*["']?\s*([\w.:-]+)/i;

const BODY_TAG = /<body[\s>]/i;
const DOCTYPE_AND_HTML_TAGS = /<!doctype[^>]*>|<\/?html[^>]*>/gi;

const ACCEPTED_LINK_PROTOCOLS: readonly string[] = ["http:", "https:"];

// Chrome that is never the page's content, stripped when Readability finds no article.
const NON_CONTENT_SELECTOR =
  "script, style, noscript, template, title, svg, nav, header, footer, aside, form";
const URL_ATTRIBUTES: readonly string[] = ["href", "src"];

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

function toAbsoluteHttpUrl(href: string, baseUrl: string): string | null {
  if (!URL.canParse(href.trim(), baseUrl)) return null;
  const url = new URL(href.trim(), baseUrl);
  return ACCEPTED_LINK_PROTOCOLS.includes(url.protocol) ? url.href : null;
}

// linkedom does no HTML5 tree building, so a page that omits <body> would parse with an
// empty body; wrapping it keeps its content where Readability and the fallback look.
function parseHtmlDocument(html: string): Document {
  return parseHTML(
    BODY_TAG.test(html)
      ? html
      : `<html><body>${html.replace(DOCTYPE_AND_HTML_TAGS, "")}</body></html>`,
  ).document;
}

// Relative links resolve against <base href> when the page declares one.
function resolveDocumentBaseUrl(document: Document, finalUrl: string): string {
  const baseHref = document.querySelector("base[href]")?.getAttribute("href");
  return (baseHref === null || baseHref === undefined
    ? null
    : toAbsoluteHttpUrl(baseHref, finalUrl)) ?? finalUrl;
}

// Readability can't absolutize without a real document URL, and a citation needs a
// working link, so every href and src is made absolute before extraction.
function parseAbsolutizedHtml({ html, finalUrl }: ReadHtmlInput): Document {
  const document = parseHtmlDocument(html);
  const baseUrl = resolveDocumentBaseUrl(document, finalUrl);
  for (const attribute of URL_ATTRIBUTES) {
    for (const element of Array.from(document.querySelectorAll(`[${attribute}]`))) {
      const absolute = toAbsoluteHttpUrl(element.getAttribute(attribute) ?? "", baseUrl);
      if (absolute !== null) element.setAttribute(attribute, absolute);
    }
  }
  return document;
}

function readMetaContent(document: Document, property: string): string | null {
  const content = document
    .querySelector(`meta[property="${property}"], meta[name="${property}"]`)
    ?.getAttribute("content")
    ?.trim();
  return content === undefined || content === "" ? null : content;
}

function toValidDate(value: string | null): Date | null {
  if (value === null) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function readChildText(element: Element, tagName: string): string | null {
  const text = element.getElementsByTagName(tagName)[0]?.textContent?.trim();
  return text === undefined || text === "" ? null : text;
}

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

/** Decode a fetched page: the header charset, else a <meta charset>, else UTF-8. */
export function decodeFetchedPage({ bytes, headerCharset }: DecodeFetchedPageInput): string {
  const prescan = new TextDecoder("latin1").decode(bytes.subarray(0, META_CHARSET_PRESCAN_BYTES));
  const charset = headerCharset ?? META_CHARSET.exec(prescan)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

// Landing and About pages are often not "readerable", so a page Readability finds no
// article in falls back to its <main> or <body> with the site chrome stripped.
/** A page's readable article, with links made absolute; its text is whitespace-collapsed. */
export function extractReadableHtml(input: ReadHtmlInput): ReadableHtml {
  const article = new Readability(parseAbsolutizedHtml(input)).parse();
  const articleText = (article?.textContent ?? "").replace(WHITESPACE_RUNS, " ").trim();
  const title = article?.title?.trim() || null;
  if (article !== null && articleText.length >= URL_SOURCE_MIN_TEXT_CHARS) {
    return { title, html: article.content ?? "", text: articleText };
  }

  const document = parseAbsolutizedHtml(input);
  const container = document.querySelector("main") ?? document.body;
  for (const element of Array.from(container.querySelectorAll(NON_CONTENT_SELECTOR))) {
    element.remove();
  }
  return {
    title,
    html: container.innerHTML,
    text: (container.textContent ?? "").replace(WHITESPACE_RUNS, " ").trim(),
  };
}

// Links come from the full page, not the article, so navigation still leads the crawl.
/** A page's followable links, canonical URL, fallback title and content date. */
export function readHtmlPageFacts({ html, finalUrl }: ReadHtmlInput): HtmlPageFacts {
  const document = parseHtmlDocument(html);
  const baseUrl = resolveDocumentBaseUrl(document, finalUrl);
  const links = Array.from(document.querySelectorAll("a[href]")).flatMap((anchor) => {
    const rel = (anchor.getAttribute("rel") ?? "").toLowerCase().split(WHITESPACE_RUNS);
    if (rel.includes("nofollow")) return [];
    const absolute = toAbsoluteHttpUrl(anchor.getAttribute("href") ?? "", baseUrl);
    return absolute === null ? [] : [absolute];
  });
  const canonicalHref = document
    .querySelector('link[rel~="canonical"][href]')
    ?.getAttribute("href");

  return {
    links,
    canonicalUrl:
      canonicalHref === null || canonicalHref === undefined
        ? null
        : toAbsoluteHttpUrl(canonicalHref, baseUrl),
    // Queried, not document.title: a wrapped page's <title> sits outside <head>.
    fallbackTitle:
      readMetaContent(document, "og:title") ??
      (document.querySelector("title")?.textContent?.trim() || null),
    contentUpdatedAt:
      toValidDate(readMetaContent(document, "article:modified_time")) ??
      toValidDate(readMetaContent(document, "article:published_time")),
  };
}

/** A sitemap's pages, or a sitemap index's child sitemaps; anything unparseable reads as empty. */
export function parseSitemapXml(xml: string): ParsedSitemap {
  const document = new DOMParser().parseFromString(xml, "text/xml");
  const rootName = document.documentElement?.localName?.toLowerCase() ?? "";

  if (rootName === "sitemapindex") {
    return {
      entries: [],
      childSitemapUrls: Array.from(document.getElementsByTagName("sitemap")).flatMap(
        (sitemap) => {
          const location = readChildText(sitemap, "loc");
          return location === null ? [] : [location];
        },
      ),
    };
  }
  if (rootName === "urlset") {
    return {
      entries: Array.from(document.getElementsByTagName("url")).flatMap(
        (entry): SitemapEntry[] => {
          const location = readChildText(entry, "loc");
          return location === null
            ? []
            : [{ url: location, lastModified: toValidDate(readChildText(entry, "lastmod")) }];
        },
      ),
      childSitemapUrls: [],
    };
  }
  return { entries: [], childSitemapUrls: [] };
}
