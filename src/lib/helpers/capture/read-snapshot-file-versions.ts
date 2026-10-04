import { CaptureFileContentKind } from "@/lib/enums/capture";
import { toCappedText } from "@/lib/helpers/harness/to-capped-text";
import { toGitBlobSha } from "@/lib/helpers/harness/to-git-blob-sha";
import { toManifestFileShas } from "@/lib/helpers/harness/to-manifest-file-shas";
import type { SnapshotManifestFile } from "@/lib/schemas";
import type { CaptureFileVersionInput } from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadSnapshotFileVersionsInput = {
  /** The window's manifest files, credential files already dropped. */
  files: readonly SnapshotManifestFile[];
  /** The uploaded versions, each named by its git blob sha. */
  blobs: readonly File[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Git's own heuristic: a NUL this early marks a file binary.
const BINARY_SNIFF_BYTES = 8_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toText(bytes: Uint8Array): string | null {
  if (bytes.subarray(0, BINARY_SNIFF_BYTES).includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

async function toFileVersion(
  blob: File,
): Promise<CaptureFileVersionInput | null> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if ((await toGitBlobSha(bytes)) !== blob.name) return null;
  const text = toText(bytes);
  return text === null
    ? {
        gitSha: blob.name,
        byteSize: bytes.byteLength,
        contentKind: CaptureFileContentKind.Binary,
      }
    : {
        gitSha: blob.name,
        byteSize: bytes.byteLength,
        contentKind: CaptureFileContentKind.Text,
        // Redacted exactly as an edit hook's original file is, so the same
        // state of a file hashes to the same body from either source.
        content: toCappedText({
          value: text,
          maxChars: Number.POSITIVE_INFINITY,
        }),
      };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Only a version the manifest names is kept, and only when its bytes hash to the
// sha it claims, so a client can't plant content under another file's sha.
/** Verify and classify the file versions a snapshot upload carried. */
export async function readSnapshotFileVersions({
  files,
  blobs,
}: ReadSnapshotFileVersionsInput): Promise<CaptureFileVersionInput[]> {
  const named = new Set(toManifestFileShas(files));
  const wanted = [
    ...new Map(
      blobs
        .filter((blob) => named.has(blob.name))
        .map((blob) => [blob.name, blob]),
    ).values(),
  ];
  const versions = await Promise.all(wanted.map(toFileVersion));
  return versions.filter(
    (version): version is CaptureFileVersionInput => version !== null,
  );
}
