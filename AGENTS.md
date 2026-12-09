# KineticForge development handoff

- Start by checking the working tree, branch and live GitHub tip. Preserve other contributors' uncommitted work. When the current feature branch is strictly behind, use a fast-forward only and stop on divergence.
- For Milestone 2.5A use `feat/milestone-2.5a-data-foundations`. Read the [revised architecture](docs/superpowers/specs/2026-12-09-kineticforge-revised-architecture.md) and [data foundations plan](docs/superpowers/plans/2026-12-09-milestone-2.5a-data-foundations.md).
- After each completed development run, commit the scoped changes, push the working feature branch to GitHub and verify the remote SHA. Report any failures or unfinished checks so another agent can continue. Never force-push or commit user data, credentials or build outputs.
- Keep merges to main, release deployments and the start of Milestone 2.5B behind separate user approval. A push to main triggers GitHub Pages.
