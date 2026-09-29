// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// `user@host:path`, the scp-like form git uses for SSH remotes; a `//` after the
// colon would make it a URL instead.
const SCP_LIKE_REMOTE = /^(?:[^@/]+@)?([^:/]+):(?!\/\/)(.+)$/;

// Only network remotes name a repository on a host; `file://` and bare paths do not.
const URL_REMOTE_PROTOCOLS: ReadonlySet<string> = new Set([
  "https:",
  "http:",
  "ssh:",
  "git:",
  "git+ssh:",
  "ssh+git:",
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// `github.com:owner/repo` also parses as a URL with a `github.com:` scheme, so
// only a network protocol short-circuits; a one-letter host is a Windows drive.
function toHostAndPath(remote: string): string | null {
  const url = URL.canParse(remote) ? new URL(remote) : null;
  if (url && URL_REMOTE_PROTOCOLS.has(url.protocol)) {
    return url.hostname === "" ? null : `${url.hostname}/${url.pathname}`;
  }
  const scpLike = SCP_LIKE_REMOTE.exec(remote);
  return scpLike && scpLike[1] !== undefined && scpLike[1].length > 1
    ? `${scpLike[1]}/${scpLike[2]}`
    : null;
}

// The CLI keys a project by this, and the server recomputes it from the
// announced remote, so a device cannot file one repository under another's key.
/** A git remote as a project key: `host/owner/repo`, lowercased, without credentials, port or `.git`; null for a local path. */
export function normalizeGitRemote(remote: string): string | null {
  const hostAndPath = toHostAndPath(remote.trim());
  if (hostAndPath === null) return null;

  const [host = "", ...segments] = hostAndPath
    .toLowerCase()
    .replace(/\.git\/*$/, "")
    .split("/")
    .filter((segment) => segment !== "");
  return host === "" || segments.length === 0
    ? null
    : [host, ...segments].join("/");
}
