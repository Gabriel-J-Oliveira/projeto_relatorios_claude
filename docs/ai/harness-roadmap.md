# Controlsul AI Toolkit and Harness Roadmap

Updated 2026-12-06. First Harness Engineering integration is complete across the shared Toolkit and its ERP/NightOwl consumers. This roadmap covers development tooling and Skills only; no application deployment was performed.

## Controlsul AI Toolkit

- Private repository: [`Gabriel-J-Oliveira/controlsul-ai-toolkit`](https://github.com/Gabriel-J-Oliveira/controlsul-ai-toolkit).
- `main` is published at `81d3b7a9100de6fb3b022ba49d3900f65c07a260`; tags `v1.0.0` (`5c1c8fd4d5dd96df92cc37d3b0cc86253e910420`) and `v1.1.0` (`b9ab22b52948daf36d95e78d184d558eedc29006`) are published and unchanged.
- v1.1.0 packages three first-party motion Skills and five separately cataloged, opt-in external Skills. The manifest and unit tests validate all eight packaged entries.
- Installation/update: authenticate to GitHub, clone with `git -c core.autocrlf=false clone ...`, checkout the approved tag, run `sync_skills.py sync` in the consumer, then `check`. The setting is required for v1.1.0's byte-exact SHA-256 manifest on Windows configurations that otherwise convert LF to CRLF. Newer Toolkit commits pin LF for hashed sources with `.gitattributes`.
- Never move an existing tag. New Skills or source updates require an explicit version/manifest review and a new tag.

## ERP Consumer

- ERP `main` now includes the Harness integration at `63396a0ca06c6cddcc90220652064c8bb1dba70e`, merged from [PR #1](https://github.com/Gabriel-J-Oliveira/projeto_relatorios_claude/pull/1) (`f2988fa324729701d5a09043ee1c12bc7a5760c2`).
- The separate source branch `feature/analytics-lab-01` remains at `510571985aec5d32146342c41b4f62847c44028a` and contains the current ten-Skill Harness structure alongside its Analytics Lab and benchmark work. That branch and its pre-existing local bytecode modifications were not rewritten or discarded.
- It contains ten Skills: `controlsul-design-system`, `analytics-dashboard`, three Toolkit motion Skills, and five external Skills. `.agents/controlsul-ai-toolkit.lock.json` pins v1.1.0 and exact source hashes. `.gitattributes` keeps Skills and lock bytes stable on Windows.
- ERP `AGENTS.md`, the generic Skill map, and motion profile are included. Analytics Lab application files, Lab-specific Playwright manifest/smoke/profile, and benchmark result documents are excluded because the Lab is absent from `main` and must stay isolated. The generic analytics Skill remains available without Lab-specific business semantics.
- The merged PR changes only Skills, persistent instructions, `.gitattributes`/ignore tooling, and documentation. No Analytics Lab application files or X/Y/Z benchmark result artifacts entered `main`; Django behavior, database, permissions, and production configuration are unchanged.

## NightOwl Consumer

- NightOwl `main` now includes the Harness integration at `fe6b1ac918a049428e43052fa26d16025bf366f6`, merged from [PR #106](https://github.com/Gabriel-J-Oliveira/rmm_project/pull/106) (`5e6dd899ac58992f2f907f50894afefde2756a19`).
- It contains five discovered Skills: three shared motion Skills, `fixing-motion-performance`, and local `nightowl-design-system`. GSAP Skills are intentionally absent because the inspected NightOwl frontend does not use GSAP.
- The merged PR changes only Skills, persistent instructions, `.gitattributes`, motion profile, and documentation. No UI, service, Windows agent, or database changes are included.

## External Skills

The Toolkit catalog and consumer locks retain origins, commits, licenses, and per-file hashes. The ERP selects four GSAP Skills from `greensock/gsap-skills` at `aed9cfd3277740755f6bfc1155c7aa645403b760`, plus `fixing-motion-performance` from `ibelick/skills` at `aa3806d9817883d1c9d7a0a31d14d22d2da06571`. NightOwl adopts only the latter. Selection is per consumer; an external Skill does not imply its runtime library is installed.

## MCPs

### Context7

`codex mcp list` reports the configured `https://mcp.context7.com/mcp` server enabled with OAuth auth mode and no token environment variable. This session did not expose Context7 as a connected Codex tool, so the server was validated directly over MCP HTTP without credentials: initialization, `tools/list`, `resolve-library-id` for Django, and `query-docs` against `/django/django` version 6.0 all succeeded. Basic read-only docs lookup required no OAuth in that test. OAuth login state remains unverified; no credentials were requested or stored.

### Chrome DevTools

`chrome-devtools` is configured enabled with `chrome-devtools-mcp@1.15.0`, `--headless --isolated --usageStatistics=false`. Codex's server list marks its auth mode `Unsupported`, but the configured stdio server initialized and exposed navigation, screenshot, and performance tools. A synthetic page served only on loopback was navigated, screenshotted, interacted with, and traced using an isolated temporary profile and `--no-performance-crux`; no console errors were reported. Artifacts were written to the local temp directory, not the repository.

## Validation and next phases

- Toolkit: manifest verification and all four sync tests passed; v1.1.0 tag verified when checked out with LF-preserving Git config.
- Codex discovery from clean checkouts: ERP has ten Skill names; NightOwl has five. Both consumer locks pass `sync_skills.py check` against Toolkit v1.1.0 and preserve the pinned tag/hash; each project pins LF for lock inputs.
- PR scope and `git diff --check` were verified before merge. The merged heads are clean; no functional suite or deployment was needed for this documentation/Skill-only integration.
- First integration phase is complete. Next: update Skills through reviewed Toolkit versions and reassess external Skills only when a consumer's actual stack needs them. Keep Analytics Lab application work and benchmark artifacts isolated from ERP `main` unless separately approved.
