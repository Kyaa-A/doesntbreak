# Contributing to doesntbreak

Thanks for your interest in improving doesntbreak. This is a Claude Agent Skill: a small set of Markdown files that teach Claude to write mobile-first web UI by default. Contributions are mostly content: clearer rules, better examples, and new responsive patterns that prevent real-world breakage.

## What lives where

- `skills/doesntbreak/SKILL.md`: the rules Claude loads, plus the `description` that triggers the skill. Keep it tight; this is always in context.
- `skills/doesntbreak/references/patterns.md`: the deep mechanics (annotated CSS, the Tailwind cheat sheet). Claude reads this on demand, so detail belongs here, not in `SKILL.md`.
- `.claude-plugin/`, `.codex-plugin/`, and `.agents/plugins/`: package the skill for Claude Code and Codex. Keep their versions aligned with `package.json`.
- `src/`: strict TypeScript source for executable helpers.
- `scripts/`: committed ESM JavaScript generated from `src/` and run by plugin users. Do not edit generated files directly.
- `hooks/` and `src/check-update.ts`: warn managed-plugin users about releases. The checker must stay dependency-free, warning-only, quiet on failure, and free of secret-bearing diagnostics.
- `README.md`: the human-facing overview. Keep it in sync when you change the rules.

## Principles

- **Mobile-first.** Base styles target the smallest screen; layer up with `min-width`. Never document a desktop-first `max-width` pattern as the default.
- **Every snippet must be correct and copy-pasteable.** Test the CSS. A wrong example in a skill teaches Claude the wrong thing.
- **From 320px up.** Any new pattern should hold at 320px with no horizontal scroll.
- **No filler, no emojis.** Terse, expert prose. The identifiers and examples carry the weight.

## Proposing a change

1. Open an issue describing the breakage the change prevents, ideally with a minimal repro (a CodePen/JSFiddle link or a short HTML snippet).
2. Fork the repo, branch, and make the change.
3. If you add or change a rule in `skills/doesntbreak/SKILL.md`, update `skills/doesntbreak/references/patterns.md` and `README.md` to match.
4. Open a PR. Use [Conventional Commits](https://www.conventionalcommits.org/) for the title (e.g. `feat: add container-query stacking pattern`).

## Testing a change locally

The Markdown skill has no build dependency. The executable helpers do have a
repository build step, but their generated JavaScript is committed for plugin users.
To try the skill:

1. Copy the skill into your Claude skills directory: `cp -r skills/doesntbreak ~/.claude/skills/doesntbreak` (for Claude Code). Or install it as a plugin. See the README.
2. Ask Claude to build or fix a layout (e.g. "build a pricing page", "this breaks on mobile, fix it").
3. Confirm the output applies the rules: no fixed widths, fluid containers, and no horizontal scroll at 320 / 375 / 768px.

Use Node 20 or newer. Install dependencies with `npm install`. Run `npm run typecheck`,
`npm run build`, and `npm test`. The test suite includes updater integration tests,
a real system-Chrome smoke test against both HTML fixtures, and generated-runtime
parity. After changing `src/`, commit the corresponding `scripts/` output and run
`npm run check:generated`. Run an individual suite with
`node --test test/check-update.test.mjs` or `node --test test/responsive-check.test.mjs`.

Validate the Claude plugin and marketplace manifests with `claude plugin validate .`.
Run `npm run check:json` to parse JSON packaging files and confirm package versions
stay aligned, then run `npm pack --dry-run`. Update checks must never change files
under the plugin root or execute an update command.

## Scope

doesntbreak is deliberately focused on layout that survives small screens. Accessibility, animation, and design-system concerns are adjacent but out of scope unless they directly prevent a small-screen break. When in doubt, open an issue first.
