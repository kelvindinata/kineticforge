# KineticForge development handoff

- Start by checking the working tree, branch and live GitHub tip. Preserve other contributors' uncommitted work. When the current feature branch is strictly behind, use a fast-forward only and stop on divergence.
- For Milestone 2.5A use `feat/milestone-2.5a-data-foundations`. Read the [revised architecture](docs/superpowers/specs/2026-12-09-kineticforge-revised-architecture.md) and [data foundations plan](docs/superpowers/plans/2026-12-09-milestone-2.5a-data-foundations.md).
- After each completed development run, commit the scoped changes, push the working feature branch to GitHub and verify the remote SHA. Report any failures or unfinished checks so another agent can continue. Never force-push or commit user data, credentials or build outputs.
- Continue combined 2.5B and 2.6 on `feat/milestone-2.5b-2.6-guided-library`, based on `a399505`. The user approved this combined milestone and deferred camera testing. Keep merges to main and release deployments behind separate approval. A push to main triggers GitHub Pages.
- Regenerate the metadata-only catalog with `node scripts/import-catalog.mjs`. Keep the upstream license and exclude third-party media. After the root build run `node scripts/verify-workout-browser.mjs` in an isolated Chrome profile. Device checks for framing, automatic finishing, EN/ID speech and recording remain pending.
