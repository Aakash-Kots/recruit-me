# Sourced from ~/.bashrc by every shell, so it must cost nothing in the ones it
# does not serve: only an interactive PTY spawned by the daemon sets this.
case "$-" in *i*) ;; *) return 0 ;; esac
[ -n "${WORKBENCH_PTY_ID:-}" ] || return 0
[ -r /home/user/.workbench/bash-preexec.sh ] || return 0

source /home/user/.workbench/bash-preexec.sh

# bash 5.1's own microsecond clock, so no prompt pays for a `date` subprocess.
__workbench_started_at=0
__workbench_command=""
__workbench_now=0

# Writes a variable rather than printing, because a command substitution would
# fork the subshell this exists to avoid.
__workbench_now_ms() {
  local epoch="${EPOCHREALTIME/,/.}"
  __workbench_now=$(( ${epoch%%.*} * 1000 + 10#${epoch##*.} / 1000 ))
}

preexec() {
  __workbench_command="$1"
  __workbench_now_ms
  __workbench_started_at="$__workbench_now"
}

# bash-preexec's saved status, not a bare `$?`: precmd has already clobbered it.
precmd() {
  local status="${__bp_last_ret_value:-$?}"
  [ -n "$__workbench_command" ] || return 0

  local encoded
  encoded="$(printf '%s' "$__workbench_command" | base64 | tr -d '\n')"
  __workbench_now_ms
  local ended_at="$__workbench_now"
  local payload
  # Base64 rather than the command itself: JSON-escaping arbitrary shell text in
  # bash is a bug factory, and a control character would cost the whole line.
  payload="{\"kind\":\"terminal_command\",\"ptyId\":\"$WORKBENCH_PTY_ID\",\"commandBase64\":\"$encoded\",\"exitCode\":$status,\"startedAt\":$__workbench_started_at,\"endedAt\":$ended_at}"
  __workbench_command=""

  # Backgrounded, timed out and disowned: a dead daemon drops a line rather than
  # stalling the prompt, and `[1]+ Done` never prints over the candidate's work.
  {
    curl -s -m 2 --unix-socket /home/user/.workbench/daemon.sock \
      -X POST -H 'Content-Type: application/json' -d "$payload" \
      http://localhost/events >/dev/null 2>&1 &
    disown
  } 2>/dev/null
}
