import { SourceDocumentFormat, SourceSyncMode } from "@/lib/enums/company-context";
import { CompanyDocumentNotFoundError } from "@/lib/errors/company-context";
import { toCompanyDocumentType } from "@/lib/helpers/company-context/to-company-document-type";
import type { CompanySourceDocumentRead, CompanySourceRecord } from "@/lib/types/company-context";
import { COMPANY_SOURCE_ADAPTERS } from "@/server/services/company-context/sources/company-source-adapters";
import { downloadObject } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoredCompanyDocument = {
  externalId: string;
  title: string;
  uri: string | null;
  originalFilename: string | null;
  contentType: string | null;
  storageKey: string | null;
  sourceUpdatedAt: Date;
  documentType: string;
  extractFacts: boolean;
};

type ReadCompanySourceDocumentInput = {
  document: StoredCompanyDocument;
  source: CompanySourceRecord;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The one place ingest tells push from pull. A pushed row is already authoritative, so it
// yields no meta; a pulled document's meta replaces what the listing guessed.
/** A document's content as its source hands it over, plus any metadata to write back. */
export async function readCompanySourceDocument({
  document,
  source,
}: ReadCompanySourceDocumentInput): Promise<CompanySourceDocumentRead> {
  const adapter = COMPANY_SOURCE_ADAPTERS[source.kind];
  switch (adapter.mode) {
    case SourceSyncMode.Push: {
      if (document.storageKey === null || document.contentType === null) {
        throw new CompanyDocumentNotFoundError();
      }
      return {
        document: {
          format: SourceDocumentFormat.File,
          bytes: await downloadObject(document.storageKey),
          mimeType: document.contentType,
          externalId: document.externalId,
          // The filename carries the extension the format sniffing reads.
          title: document.originalFilename ?? document.title,
          uri: document.uri,
          sourceUpdatedAt: document.sourceUpdatedAt,
          documentType: toCompanyDocumentType(document.documentType),
          extractFacts: document.extractFacts,
        },
        meta: null,
      };
    }
    case SourceSyncMode.Pull: {
      const fetched = await adapter.fetchDocument({
        source,
        externalId: document.externalId,
        getAccessToken: null,
      });
      return {
        document: fetched,
        meta: {
          externalId: fetched.externalId,
          title: fetched.title,
          uri: fetched.uri,
          sourceUpdatedAt: fetched.sourceUpdatedAt,
          documentType: fetched.documentType,
          extractFacts: fetched.extractFacts,
        },
      };
    }
  }
}
