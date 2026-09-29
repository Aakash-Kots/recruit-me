import { and, eq } from "drizzle-orm";
import {
  COMPANY_SOURCE_SYNC_LEASE_MS,
  COMPANY_URL_SOURCES_MAX_PER_ORG,
  URL_SOURCE_DEFAULT_MAX_DEPTH,
  URL_SOURCE_DEFAULT_MAX_PAGES,
} from "@/lib/constants/company-context";
import { INNGEST_EVENT_COMPANY_SOURCE_SYNC } from "@/lib/constants/inngest-events";
import { CompanySourceKind, CompanySourceStatus, UrlSourceMode } from "@/lib/enums/company-context";
import { ValidationError } from "@/lib/errors/common";
import {
  CompanySourceAlreadyExistsError,
  CompanySourceLimitReachedError,
  CompanySourceNotFoundError,
} from "@/lib/errors/company-context";
import { normalizeSourceUrl } from "@/lib/helpers/company-context/normalize-source-url";
import type { CreateUrlCompanySourceInput, UrlCompanySourceConfig } from "@/lib/schemas";
import { db, type DbOrTransaction } from "@/server/db/client";
import { companySource } from "@/server/db/schema";
import { inngest } from "@/server/inngest";
import { assertPublicUrl } from "@/server/lib/network/assert-public-url";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateUrlCompanySourceServiceInput = {
  userId: string;
  input: CreateUrlCompanySourceInput;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const URL_SCHEME = /^[a-z][a-z\d+.-]*:\/\//i;
const DEFAULT_URL_SCHEME = "https://";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A pasted "acme.com" is taken as https; anything else is judged as typed.
function toUrlSourceConfig(input: CreateUrlCompanySourceInput): UrlCompanySourceConfig {
  const typedUrl = URL_SCHEME.test(input.url) ? input.url : `${DEFAULT_URL_SCHEME}${input.url}`;
  const url = normalizeSourceUrl(typedUrl);
  if (url === null) throw new ValidationError("Enter a public http or https URL");
  const pathname = new URL(url).pathname;

  if (input.mode === UrlSourceMode.Page) {
    return {
      kind: CompanySourceKind.Url,
      url,
      mode: UrlSourceMode.Page,
      maxDepth: 0,
      maxPages: 1,
      includePathPrefix: null,
      documentType: input.documentType,
    };
  }
  return {
    kind: CompanySourceKind.Url,
    url,
    mode: UrlSourceMode.Crawl,
    maxDepth: input.maxDepth ?? URL_SOURCE_DEFAULT_MAX_DEPTH,
    maxPages: input.maxPages ?? URL_SOURCE_DEFAULT_MAX_PAGES,
    includePathPrefix: input.isScopedToPath && pathname !== "/" ? pathname : null,
    documentType: input.documentType,
  };
}

function isSameUrlSource(left: UrlCompanySourceConfig, right: UrlCompanySourceConfig): boolean {
  return (
    left.url === right.url &&
    left.mode === right.mode &&
    left.includePathPrefix === right.includePathPrefix
  );
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The address is checked here so a private one fails in the dialog, not a minute later
// in the first sync. The source is created already leased, so the schedule leaves it alone.
/** Add a URL source to a workspace and start its first sync. */
export async function createUrlCompanySource({
  userId,
  input,
  database = db,
}: CreateUrlCompanySourceServiceInput): Promise<string> {
  const config = toUrlSourceConfig(input);
  await assertPublicUrl(new URL(config.url));

  const urlSources = await database
    .select({ config: companySource.config })
    .from(companySource)
    .where(
      and(
        eq(companySource.organizationId, input.organizationId),
        eq(companySource.kind, CompanySourceKind.Url),
      ),
    );
  if (urlSources.length >= COMPANY_URL_SOURCES_MAX_PER_ORG) {
    throw new CompanySourceLimitReachedError();
  }
  const isDuplicate = urlSources.some(
    (source) =>
      source.config.kind === CompanySourceKind.Url && isSameUrlSource(source.config, config),
  );
  if (isDuplicate) throw new CompanySourceAlreadyExistsError();

  const leaseUntil = new Date(Date.now() + COMPANY_SOURCE_SYNC_LEASE_MS);
  const [created] = await database
    .insert(companySource)
    .values({
      organizationId: input.organizationId,
      kind: CompanySourceKind.Url,
      config,
      status: CompanySourceStatus.Syncing,
      nextSyncAt: leaseUntil,
      createdByUserId: userId,
    })
    .returning({ id: companySource.id });
  if (created === undefined) throw new CompanySourceNotFoundError();

  await inngest.send({
    id: `company-source-sync-${created.id}-created`,
    name: INNGEST_EVENT_COMPANY_SOURCE_SYNC,
    data: {
      sourceId: created.id,
      organizationId: input.organizationId,
      expectedCursorVersion: null,
    },
  });
  return created.id;
}
