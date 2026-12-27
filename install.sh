#!/usr/bin/env bash
# Installs the TestProof skills and reviewer agent without the plugin system.
#
# Usage:
#   ./install.sh                     user level: $CLAUDE_CONFIG_DIR, or ~/.claude when it is not set
#   ./install.sh --project <dir>     project level: <dir>/.claude (commit it to share with the team)
#   ./install.sh --link              symlink instead of copy (edits in this repo apply immediately)
#   ./install.sh --uninstall [--project <dir>]
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
LINK=0
UNINSTALL=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --project)
      if [[ ! -d "${2:-}" ]]; then echo "Folder not found: ${2:-(none given)}. Use --project <existing folder>." >&2; exit 2; fi
      TARGET="$(cd "$2" && pwd)/.claude"; shift ;;
    --link) LINK=1 ;;
    --uninstall) UNINSTALL=1 ;;
    -h|--help) sed -n '2,8p' "$0"; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done

ITEMS=(skills/testproof skills/test-reviewer agents/testproof-reviewer.md)

# Every TestProof file names the plugin, so anything else with the same name belongs to someone else.
is_ours() {
  local file="$1"
  if [[ -d "$file" ]]; then file="$file/SKILL.md"; fi
  [[ -L "$1" && "$(readlink "$1")" == "$REPO_DIR/"* ]] || grep -q 'TestProof' "$file" 2>/dev/null
}

# Check everything first, so a refusal leaves the target untouched.
for item in "${ITEMS[@]}"; do
  path="$TARGET/$item"
  if [[ -e "$path" || -L "$path" ]] && ! is_ours "$path"; then
    echo "Not a TestProof file, nothing changed: $path" >&2
    exit 1
  fi
done

for item in "${ITEMS[@]}"; do rm -rf "${TARGET:?}/$item"; done

if [[ $UNINSTALL -eq 1 ]]; then
  echo "Removed TestProof from $TARGET"
  exit 0
fi

mkdir -p "$TARGET/skills" "$TARGET/agents"
for item in "${ITEMS[@]}"; do
  if [[ $LINK -eq 1 ]]; then
    ln -s "$REPO_DIR/$item" "$TARGET/$item"
  else
    cp -R "$REPO_DIR/$item" "$TARGET/$item"
  fi
done

echo "Installed into $TARGET"
echo "  skill: testproof            build, migrate, triage and check tests"
echo "  skill: test-reviewer        review tests without the agent"
echo "  agent: testproof-reviewer   read-only test review"
echo "Start a new Claude Code session to load them."
