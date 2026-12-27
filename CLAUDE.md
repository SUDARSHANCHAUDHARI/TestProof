# Claude Code - TestProof

Shared instructions live in `AGENTS.md`. The import below loads them.

@AGENTS.md

Claude-only working rules:

- Edit for existing files, Write only for new files or a full rewrite.
- Never route a file write through Bash to get past a hook. If a hook blocks a change,
  report it and stop.
