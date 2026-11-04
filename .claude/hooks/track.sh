#!/usr/bin/env bash
# PostToolUse: record required reads and note that the session edited files.
source "$(dirname "$0")/lib.sh"

tool=$(jq -r '.tool_name' <<<"$INPUT")
path=$(rel_path "$(jq -r '.tool_input.file_path // .tool_input.notebook_path // ""' <<<"$INPUT")")
[ -z "$path" ] && exit 0

# A Read counts only if it covered the whole file. Writing a required doc (e.g. the
# session's own new log entry) counts as having read it.
if required_docs | grep -qxF "$path"; then
  if [ "$tool" = "Read" ]; then
    offset=$(jq -r '.tool_input.offset // 0' <<<"$INPUT")
    limit=$(jq -r '.tool_input.limit // 0' <<<"$INPUT")
    lines=$(wc -l < "$ROOT/$path")
    if [ "$offset" -le 1 ] && { [ "$limit" -eq 0 ] || [ "$limit" -ge "$lines" ]; }; then
      echo "$path" >> "$STATE/reads"
    fi
  else
    echo "$path" >> "$STATE/reads"
  fi
fi

if [ "$tool" != "Read" ]; then
  case $path in ai-docs/*|AI_LOGS.md) ;; *) touch "$STATE/edited" ;; esac
fi
exit 0
