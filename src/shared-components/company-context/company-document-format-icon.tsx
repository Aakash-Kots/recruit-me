import type { Icon } from "@phosphor-icons/react";
import { FileDoc, FileHtml, FileMd, FilePdf, FileText, FileTxt } from "@phosphor-icons/react";
import { CompanyDocumentFileFormat } from "@/lib/enums/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyDocumentFormatIconProps = {
  /** Null when the filename names no format we read; a plain page stands in. */
  format: CompanyDocumentFileFormat | null;
  className?: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FORMAT_ICONS: Readonly<Record<CompanyDocumentFileFormat, Icon>> = {
  [CompanyDocumentFileFormat.Pdf]: FilePdf,
  [CompanyDocumentFileFormat.Docx]: FileDoc,
  [CompanyDocumentFileFormat.Markdown]: FileMd,
  [CompanyDocumentFileFormat.Text]: FileTxt,
  [CompanyDocumentFileFormat.Html]: FileHtml,
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The file icon for a company document's format, decorative only. */
export function CompanyDocumentFormatIcon({ format, className }: CompanyDocumentFormatIconProps) {
  const FormatIcon = format === null ? FileText : FORMAT_ICONS[format];
  return <FormatIcon aria-hidden weight="duotone" className={className} />;
}
