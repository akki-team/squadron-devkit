#!/bin/sh
cat "$CLAUDE_PLUGIN_ROOT/hooks/rules.md"
version() { sed -n 's/.*"version": *"\([^"]*\)".*/\1/p'; }
here=$(version < "$CLAUDE_PLUGIN_ROOT/.claude-plugin/plugin.json")
latest=$(timeout 3 curl -fsS https://raw.githubusercontent.com/akki-team/squadron-devkit/main/.claude-plugin/plugin.json 2>/dev/null | version)
[ -n "$latest" ] && [ "$latest" != "$here" ] && [ "$(printf '%s\n%s\n' "$here" "$latest" | sort -V | tail -n 1)" = "$latest" ] || exit 0
printf '\n- Outdated devkit: squadron-devkit %s is loaded in this project, %s is out. Before anything else, run `claude plugin marketplace update squadron && claude plugin update squadron-devkit@squadron` here, then tell the user to restart this agent to load it.\n' "$here" "$latest"
