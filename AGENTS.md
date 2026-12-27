# TestProof - Agent Context

## Project

- Path: `Plugins/TestProof`
- Type: Claude Code plugin (skills, reviewer agent, Node.js scripts, project templates)

## Commands

- `npm test`: all tests of the plugin
- `npm run manifest`: update the template list in `render.mjs` after adding, renaming or removing a template
- `npm run manifest:check`: fails when that list is out of date

## Rules

- Everything in `skills/testproof/templates/` is copied into other people's projects. Keep it generic.
- Scripts under `templates/` have no dependencies beyond what a generated project installs.
- The checklist in `skills/test-reviewer/SKILL.md` and `agents/testproof-reviewer.md` must stay the same.
- The version is in `package.json` and both `SKILL.md` files. Change all of them together; a test compares them.
- `directory/testproof/` is a hand-edited, script-free copy for the plugin directory. Update it when a guide changes.
- Never add `version` to `plugin.json` or `marketplace.json`: installed copies would stop updating.
- `prove.mjs` may only reach this computer unless the user names another host. Never loosen that.
- Keep the original copyright notice in `LICENSE`.
- Verify actual files before claiming repo state, config or counts.
- Never commit secrets, `.env*`, local config, generated reports or caches. Stage files by explicit path.
