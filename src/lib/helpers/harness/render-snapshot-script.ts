import {
  DIFF_IGNORED_PATHS,
  DIFF_IGNORED_SUFFIXES,
} from "@/lib/constants/diffs";
import {
  HARNESS_HOST_HEADER,
  HARNESS_SENSITIVE_FILE_PATTERNS,
  HARNESS_SNAPSHOT_BLOBS_MAX_BYTES,
  HARNESS_SNAPSHOT_FILE_MAX_BYTES,
  HARNESS_SNAPSHOT_LOCK_WAIT_STEPS,
  HARNESS_SNAPSHOT_MANIFEST_MAX_BYTES,
  HARNESS_TRANSCRIPT_RANGE_MAX_BYTES,
} from "@/lib/constants/harness";
import {
  ClaudeHookEventName,
  HarnessHookHost,
  HarnessRouteSegment,
  SnapshotBoundary,
} from "@/lib/enums/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RenderSnapshotScriptInput = {
  /** The public origin the script uploads to, from WORKBENCH_API_PUBLIC_URL. */
  apiOrigin: string;
  /** The assessment's repo-purpose token, baked into the upload. */
  repoToken: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Matches the http hooks' own cap, so the payload the server re-reads is the same.
const EVENT_MAX_BYTES = 1_000_000;

// A run killed by the hook timeout skips its trap, so a lock this old is its.
const STALE_LOCK_MINUTES = 1;

const UPLOAD_TIMEOUT_SECONDS = 20;

// Claude Code writes a turn's last lines only once its sync Stop hooks return,
// so a stop's upload waits this long, at most, for the file to grow.
const TRANSCRIPT_FLUSH_WAIT_SECONDS = 10;

// Only commit entries leave the working tree where it was; anything else in the
// reflog between two snapshots (checkout, merge, reset, rebase) replaced it.
const WORKING_TREE_PRESERVING_REFLOG_SUBJECTS = [
  "commit: ",
  "commit (amend): ",
  "commit (initial): ",
];

const REFLOG_SCAN_LIMIT = 200;

// Git before 2.13 rejects `attr:` magic and fails the whole diff, so the script
// probes for it before passing it.
const GENERATED_ATTRIBUTE_PATHSPEC = ":(exclude,attr:linguist-generated)";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toShellLiteral(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

// Claude Code writes its hook JSON on one line, and a key inside a string value
// has its quotes escaped, so only the real key matches; an escaped quote in the
// value fails the match and reads as empty.
function toHookFieldReader(field: string): string {
  return String.raw`sed -n 's/.*"${field}" *: *"\([^"\\]*\)".*/\1/p' "$tmp/event" | head -n 1`;
}

// Applied to diff-tree as well as add: a tracked secret file is in the first
// run's HEAD tree, so a diff without the exclude would name it as removed.
function toExcludePathspecs(): string {
  return HARNESS_SENSITIVE_FILE_PATTERNS.map((pattern) =>
    toShellLiteral(`:(exclude,glob)**/${pattern}`),
  ).join(" ");
}

// Diff only, never add: the tree keeps every file, so the window chain stays
// exact while lockfiles and build output stop filling the manifest cap.
function toIgnoredDiffPathspecs(): string {
  const globs = DIFF_IGNORED_PATHS.map((entry) =>
    entry.endsWith("/") ? `**/${entry}**` : `**/${entry}`,
  );
  const suffixGlobs = DIFF_IGNORED_SUFFIXES.map((suffix) => `**/*${suffix}`);
  return [
    ...globs.map((glob) => toShellLiteral(`:(exclude,glob)${glob}`)),
    ...suffixGlobs.map((glob) =>
      toShellLiteral(`:(exclude,glob,icase)${glob}`),
    ),
  ].join(" ");
}

// /////////////////////////////////////////////
/* Renderer */
// /////////////////////////////////////////////

// Only the tree is taken in the foreground, so it is exact at the hook edge; the
// diff and upload are backgrounded so a prompt or command never waits on them. Nothing reaches stdout,
// which a UserPromptSubmit hook injects into the model, and nothing exits 2.
/** Render the POSIX sh script the committed hooks run to snapshot the working tree and sync the transcript. */
export function renderSnapshotScript({
  apiOrigin,
  repoToken,
}: RenderSnapshotScriptInput): string {
  const excludes = toExcludePathspecs();
  const ignored = toIgnoredDiffPathspecs();
  const hooksOrigin = `${apiOrigin}/api/harness/hooks/${HarnessRouteSegment.ClaudeCode}`;
  const url = `${hooksOrigin}/snapshot`;
  const missingUrl = `${url}/missing`;
  const transcriptUrl = `${hooksOrigin}/transcript`;
  const authorization = toShellLiteral(`Authorization: Bearer ${repoToken}`);
  const preservingSubjects = WORKING_TREE_PRESERVING_REFLOG_SUBJECTS.map(
    (subject) => `${toShellLiteral(subject)}*`,
  ).join("|");

  return `#!/bin/sh
# Telos assessment capture: records which files in this repository changed, and
# their contents, when you send a prompt, around each shell command the agent
# runs and when the agent finishes, and uploads the agent's transcript as it
# grows. See the assessment page for what is collected. It uses a private git
# index, so your index, branches and status are never touched.

case "$1" in
  snapshot)
    case "$2" in
      ${SnapshotBoundary.Prompt}|${SnapshotBoundary.Stop}|${SnapshotBoundary.ToolPre}|${SnapshotBoundary.ToolPost}) boundary=$2 ;;
      *) exit 0 ;;
    esac ;;
  transcript) ;;
  *) exit 0 ;;
esac
exec >/dev/null 2>&1
trap 'exit 0' HUP INT TERM
command -v git || exit 0
command -v curl || exit 0
export GIT_OPTIONAL_LOCKS=0
authorization=${authorization}
host="${HARNESS_HOST_HEADER}: \${CURSOR_VERSION:+${HarnessHookHost.Cursor}}"

cd "\${CLAUDE_PROJECT_DIR:-.}" || exit 0
toplevel=$(git rev-parse --show-toplevel) || exit 0
cd "$toplevel" || exit 0
toplevel=$(pwd -P) || exit 0
gitdir=$(git rev-parse --absolute-git-dir) || exit 0

# Each transcript file keeps its own offset, so runs need no lock: a range sent
# twice dedupes on the server, and the offset only moves by what it consumed.
if [ "$1" = transcript ]; then
  tmp=
  trap 'rm -rf "$tmp"' EXIT
  tmp=$(mktemp -d "\${TMPDIR:-/tmp}/telos.XXXXXX") || exit 0
  head -c ${EVENT_MAX_BYTES} > "$tmp/event" || exit 0
  session=$(${toHookFieldReader("session_id")})
  hook=$(${toHookFieldReader("hook_event_name")})
  if [ "$hook" = ${ClaudeHookEventName.SubagentStop} ]; then
    transcript=$(${toHookFieldReader("agent_transcript_path")})
  else
    transcript=$(${toHookFieldReader("transcript_path")})
  fi
  [ -n "$session" ] && [ -f "$transcript" ] || exit 0
  case "$hook" in
    ${ClaudeHookEventName.Stop}|${ClaudeHookEventName.SubagentStop})
      size=$(($(wc -c < "$transcript")))
      deadline=$(($(date +%s) + ${TRANSCRIPT_FLUSH_WAIT_SECONDS}))
      while [ $(($(wc -c < "$transcript"))) -le "$size" ] && [ "$(date +%s)" -lt "$deadline" ]; do
        sleep 0.1 || sleep 1
      done ;;
  esac
  offsets="$gitdir/telos/transcripts"
  mkdir -p "$offsets" || exit 0
  offset_file="$offsets/\${transcript##*/}.offset"
  offset=0
  [ -f "$offset_file" ] && read -r offset < "$offset_file"
  case "$offset" in
    ''|*[!0-9]*) offset=0 ;;
  esac
  tail -c +$((offset + 1)) "$transcript" | head -c ${HARNESS_TRANSCRIPT_RANGE_MAX_BYTES} > "$tmp/range"
  [ -s "$tmp/range" ] || exit 0
  status=$(curl -sS --max-time ${UPLOAD_TIMEOUT_SECONDS} --retry 2 -o "$tmp/answer" -w '%{http_code}' \\
    -H "$authorization" -H "$host" \\
    --form-string "sessionId=$session" \\
    --form-string "sentAt=$(date -u +%Y-%m-%dT%H:%M:%SZ)" \\
    -F "range=@$tmp/range;type=application/octet-stream" \\
    ${toShellLiteral(transcriptUrl)})
  case "$status" in
    2??) ;;
    *) exit 0 ;;
  esac
  consumed=$(sed -n 's/.*"consumedBytes" *: *\\([0-9][0-9]*\\).*/\\1/p' "$tmp/answer" | head -n 1)
  [ -n "$consumed" ] || exit 0
  printf '%s\\n' $((offset + consumed)) > "$offset_file.tmp" || exit 0
  mv -f "$offset_file.tmp" "$offset_file"
  exit 0
fi

if command -v sha256sum; then hasher=sha256sum
elif command -v shasum; then hasher='shasum -a 256'
else exit 0
fi
state="$gitdir/telos"
mkdir -p "$state" || exit 0

# Every agent shell command takes this lock twice, so a held one is waited out in
# short steps; a run that never gets it leaves last alone and widens the next window.
lock="$state/lock"
tries=0
until mkdir "$lock"; do
  tries=$((tries + 1))
  [ "$tries" -gt ${HARNESS_SNAPSHOT_LOCK_WAIT_STEPS} ] && exit 0
  if [ -n "$(find "$lock" -maxdepth 0 -mmin +${STALE_LOCK_MINUTES})" ]; then
    rm -rf "$lock"
  else
    sleep 0.05 || sleep 1
  fi
done
tmp=
trap 'rm -rf "$lock" "$tmp"' EXIT
tmp=$(mktemp -d "\${TMPDIR:-/tmp}/telos.XXXXXX") || exit 0
head -c ${EVENT_MAX_BYTES} > "$tmp/event" || exit 0

index="$state/index"
# -p keeps the index's mtime: a fresh one would hide same-second, same-size edits from git.
[ -f "$index" ] || cp -p "$gitdir/index" "$index" || rm -f "$index"
GIT_INDEX_FILE="$index" git add -A -- . ${excludes} || exit 0
tree=$(GIT_INDEX_FILE="$index" git write-tree) || exit 0
head=$(git rev-parse -q --verify HEAD)
session=$(${toHookFieldReader("session_id")})
hook_key=$(${toHookFieldReader("tool_use_id")})
[ -n "$hook_key" ] || hook_key=$(${toHookFieldReader("prompt_id")})

# Every observation records itself, uploaded or not, so the next upload names
# the hook that opened its window.
prev_tree=
prev_head=
prev_boundary=${SnapshotBoundary.None}
prev_session=-
prev_key=-
[ -f "$state/last" ] && read -r prev_tree prev_head prev_boundary prev_session prev_key < "$state/last"
[ "$prev_head" = - ] && prev_head=
printf '%s %s %s %s %s\n' "$tree" "\${head:--}" "$boundary" "\${session:--}" "\${hook_key:--}" > "$state/last.tmp" || exit 0
mv -f "$state/last.tmp" "$state/last" || exit 0
rm -rf "$lock"

# A command that changed nothing (ls, a test run) uploads nothing; a turn edge
# always uploads, because its git context binds the session to this checkout.
case "$boundary" in
  ${SnapshotBoundary.ToolPre}|${SnapshotBoundary.ToolPost})
    [ -n "$prev_tree" ] && [ "$prev_tree" = "$tree" ] && [ "$prev_head" = "$head" ] && exit 0 ;;
esac

# Trees and commits never change, so everything past the freeze is deferred to
# the background, where the next command can't wait on it.
trap - EXIT
(
  trap 'rm -rf "$tmp"' EXIT
  head_moved=0
  if [ -z "$prev_tree" ]; then
    prev_tree=$(git rev-parse -q --verify 'HEAD^{tree}')
  elif ! git cat-file -e "$prev_tree^{tree}"; then
    head_moved=1
  elif [ "$prev_head" != "$head" ]; then
    # The scan starts at the frozen HEAD, so a checkout after the freeze isn't counted.
    head_moved=1
    reached=
    git reflog show --format='%H %gs' -n ${REFLOG_SCAN_LIMIT} HEAD > "$tmp/reflog"
    while read -r sha subject; do
      [ -z "$reached" ] && [ "$sha" != "$head" ] && continue
      reached=1
      if [ "$sha" = "$prev_head" ]; then
        head_moved=0
        break
      fi
      case "$subject" in
        ${preservingSubjects}) ;;
        *) break ;;
      esac
    done < "$tmp/reflog"
  fi

  : > "$tmp/manifest"
  files_truncated=0
  if [ "$head_moved" = 0 ] && [ -n "$prev_tree" ] && [ "$prev_tree" != "$tree" ]; then
    generated=${toShellLiteral(GENERATED_ATTRIBUTE_PATHSPEC)}
    git diff-tree --quiet "$tree" "$tree" -- . "$generated" || generated=
    git diff-tree -r -z -M --raw --no-abbrev "$prev_tree" "$tree" -- . ${excludes} ${ignored} \${generated:+"$generated"} | head -c ${HARNESS_SNAPSHOT_MANIFEST_MAX_BYTES} > "$tmp/manifest"
    manifest_bytes=$(wc -c < "$tmp/manifest")
    [ $((manifest_bytes)) -ge ${HARNESS_SNAPSHOT_MANIFEST_MAX_BYTES} ] && files_truncated=1
  fi

  common=$(git rev-parse --git-common-dir) && common=$(cd "$common" && pwd -P) || exit 0
  key=$(printf '%s|%s' "$common" "$toplevel" | $hasher | cut -d ' ' -f 1) || exit 0
  branch=$(git symbolic-ref -q --short HEAD)
  base_ref=$(git symbolic-ref -q --short refs/remotes/origin/HEAD)
  if [ -z "$base_ref" ]; then
    for candidate in origin/main origin/master; do
      if git rev-parse -q --verify "refs/remotes/$candidate"; then
        base_ref=$candidate
        break
      fi
    done
  fi
  merge_base=
  [ -n "$base_ref" ] && [ -n "$head" ] && merge_base=$(git merge-base "$head" "$base_ref")

  set -- --form-string "boundary=$boundary" --form-string "openedByBoundary=$prev_boundary" --form-string "openedBySessionId=$prev_session" --form-string "openedByHookKey=$prev_key" --form-string "tree=$tree" --form-string "headMoved=$head_moved" --form-string "filesTruncated=$files_truncated" --form-string "worktreeKey=$key" --form-string "worktreeRootName=\${toplevel##*/}"
  [ -n "$prev_tree" ] && set -- "$@" --form-string "prevTree=$prev_tree"
  [ -n "$head" ] && set -- "$@" --form-string "headSha=$head"
  [ -n "$branch" ] && set -- "$@" --form-string "branchName=$branch"
  [ -n "$base_ref" ] && set -- "$@" --form-string "baseBranchName=\${base_ref#origin/}"
  [ -n "$merge_base" ] && set -- "$@" --form-string "mergeBaseSha=$merge_base"

  # Only the versions the server doesn't hold yet are sent, so a file's text
  # crosses the network once however many windows touch it.
  if [ -s "$tmp/manifest" ]; then
    set -- "$@" -F "manifest=@$tmp/manifest;type=application/octet-stream"
    curl -sS --max-time ${UPLOAD_TIMEOUT_SECONDS} --retry 2 -o "$tmp/missing" \\
      -H "$authorization" -H "$host" \\
      -F "manifest=@$tmp/manifest;type=application/octet-stream" \\
      ${toShellLiteral(missingUrl)}
    [ -f "$tmp/missing" ] && mkdir "$tmp/blobs"
    blob_bytes=0
    [ -d "$tmp/blobs" ] && while read -r sha; do
      case "$sha" in
        *[!0-9a-f]*|'') continue ;;
      esac
      [ \${#sha} -eq 40 ] || continue
      size=$(git cat-file -s "$sha") || continue
      [ $((size)) -gt ${HARNESS_SNAPSHOT_FILE_MAX_BYTES} ] && continue
      [ $((blob_bytes + size)) -gt ${HARNESS_SNAPSHOT_BLOBS_MAX_BYTES} ] && continue
      git cat-file blob "$sha" > "$tmp/blobs/$sha" || continue
      blob_bytes=$((blob_bytes + size))
      set -- "$@" -F "blob=@$tmp/blobs/$sha;filename=$sha;type=application/octet-stream"
    done < "$tmp/missing"
  fi
  curl -sS --max-time ${UPLOAD_TIMEOUT_SECONDS} --retry 2 -o /dev/null \\
    -H "$authorization" -H "$host" \\
    -F "event=<$tmp/event" "$@" \\
    ${toShellLiteral(url)}
) </dev/null >/dev/null 2>&1 &
exit 0
`;
}
