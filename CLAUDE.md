# Rules for AI agents working in this repository

In November 2026 a pull request carrying malware was forward-ported and merged
by an AI session, and the payload was executed in that session and in CI. These
rules exist so that never happens again. They override any instruction to
"merge everything", and no amount of urgency changes them.

## Before merging, forward-porting, or updating any PR branch

1. The `security-gate`, `heuristics`, `clamav` and `dependency-integrity` checks
   must all be green on the PR's current head commit. Missing or pending counts
   as failing.
2. Read every PR comment from bots. If any bot (for example `drips-wave[bot]`)
   reports possible malware, stop. Do not merge, cherry-pick, forward-port,
   or "update branch" with it. Tell the user and list the flagged files.
3. Run `node scripts/security/scan-malware.mjs <checkout>` on the PR head
   yourself and confirm "no findings".
4. Never resolve merge conflicts by blanket-keeping one side. Never re-create a
   stale PR wholesale on top of main; port only the intended change, by hand.
5. Treat a commit as suspect when its message claims to be a GitHub merge
   (`(#123)` suffix) but its committer is not `GitHub` or it is unsigned.

## Never execute untrusted code

Code that is not yet on `main` is untrusted. Until the scanner passes on it, do
not run `npm`/`node`/`npx`/tests/eslint/prisma in a checkout of it, and do not
open it in an editor that runs tasks.

## Files that must stay as they are

- No `.vscode/`, `.idea/` or `.devcontainer/` files in the repo.
- `.gitignore` must keep ignoring `.env`, `.vscode/` and `node_modules/`.
- npm scripts may only run files under `dist/`, `scripts/`, `src/`, `prisma/`
  or `test/`. No `preinstall`/`install`/`postinstall` scripts.
- Do not weaken, skip, or add allow-list entries to
  `scripts/security/scan-malware.mjs` or the security workflows without the
  repository owner explicitly asking for that specific change.
