import {
  COMPANY_CONTEXT_FETCH_USER_AGENT,
  URL_SOURCE_ACCEPTED_CONTENT_TYPES,
  URL_SOURCE_HTML_CONTENT_TYPES,
  URL_SOURCE_MIN_TEXT_CHARS,
  URL_SOURCE_UNREADABLE_MESSAGE,
} from "@/lib/constants/company-context";
import { SourceDocumentFormat } from "@/lib/enums/company-context";
import { ValidationError } from "@/lib/errors/common";
import { CompanyDocumentUnreadableError } from "@/lib/errors/company-context";
import { formatUrlPageTitle } from "@/lib/helpers/company-context/format-url-page-title";
import { urlCompanySourceConfigSchema } from "@/lib/schemas";
import type {
  FetchSourceDocumentInput,
  FetchedSourceDocument,
  SourceDocumentMeta,
} from "@/lib/types/company-context";
import { fetchPublicUrl } from "@/server/lib/network/fetch-public-url";
import {
  decodeFetchedPage,
  extractReadableHtml,
  readHtmlPageFacts,
} from "@/server/services/company-context/helpers";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HTML_MIME_TYPE = "text/html";
const TEXT_CONTENT_TYPES: readonly string[] = ["text/plain", "text/markdown"];

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// robots.txt was read by the listing minutes earlier, so it is not fetched again here.
/** One URL source page, as a file the ingest normalizer parses: HTML reduced to its article. */
export async function fetchUrlSourceDocument({
  source,
  externalId,
}: FetchSourceDocumentInput): Promise<FetchedSourceDocument> {
  const parsedConfig = urlCompanySourceConfigSchema.safeParse(source.config);
  if (!parsedConfig.success) throw new ValidationError("This URL source's settings are invalid");

  const response = await fetchPublicUrl({
    url: new URL(externalId),
    userAgent: COMPANY_CONTEXT_FETCH_USER_AGENT,
    acceptContentTypes: URL_SOURCE_ACCEPTED_CONTENT_TYPES,
  });
  if (response.body === null || response.contentType === null) {
    throw new CompanyDocumentUnreadableError();
  }
  const lastModifiedMs = Date.parse(response.headers.get("last-modified") ?? "");
  const lastModified = Number.isNaN(lastModifiedMs) ? null : new Date(lastModifiedMs);
  const meta: SourceDocumentMeta = {
    externalId,
    title: formatUrlPageTitle(externalId),
    uri: externalId,
    sourceUpdatedAt: lastModified ?? new Date(),
    documentType: parsedConfig.data.documentType,
    extractFacts: true,
  };

  if (URL_SOURCE_HTML_CONTENT_TYPES.includes(response.contentType)) {
    const finalUrl = response.finalUrl.href;
    const html = decodeFetchedPage({ bytes: response.body, headerCharset: response.charset });
    const readable = extractReadableHtml({ html, finalUrl });
    if (readable.text.length < URL_SOURCE_MIN_TEXT_CHARS) {
      throw new CompanyDocumentUnreadableError(URL_SOURCE_UNREADABLE_MESSAGE);
    }
    const facts = readHtmlPageFacts({ html, finalUrl });
    const title = readable.title ?? facts.fallbackTitle ?? meta.title;
    const escapedTitle = title
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
    return {
      ...meta,
      title,
      sourceUpdatedAt: facts.contentUpdatedAt ?? meta.sourceUpdatedAt,
      format: SourceDocumentFormat.File,
      bytes: new TextEncoder().encode(
        `<article><h1>${escapedTitle}</h1>${readable.html}</article>`,
      ),
      mimeType: HTML_MIME_TYPE,
    };
  }

  // The normalizer reads text as strict UTF-8, so a page in another charset is re-encoded.
  const bytes = TEXT_CONTENT_TYPES.includes(response.contentType)
    ? new TextEncoder().encode(
        decodeFetchedPage({ bytes: response.body, headerCharset: response.charset }),
      )
    : response.body;
  return { ...meta, format: SourceDocumentFormat.File, bytes, mimeType: response.contentType };
}
