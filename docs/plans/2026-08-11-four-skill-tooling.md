# Four-Skill Tooling Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add selective TypeScript and independent CI to four separately published skill repositories.

**Architecture:** Doesntbreak compiles typed source into committed ESM runtime files; users execute JavaScript without a TypeScript runtime. Handoff, ELI5, and TLDR retain their current runtimes and gain repository-specific CI plus concise architecture documentation.

**Tech Stack:** TypeScript strict, Node.js 20, GitHub Actions, existing Node test runners and shell fixture validators.

---

### Task 1: Type Doesntbreak executable tooling

**Files:** Create `src/responsive-check.ts`, `src/check-update.ts`, `tsconfig.json`; modify runtime scripts, tests, package metadata, hooks, README, CONTRIBUTING, and SECURITY.

1. Add failing contract tests requiring strict typecheck and generated runtime parity.
2. Move executable logic to typed source with explicit CLI/result/error types.
3. Compile committed ESM runtime files for plugin users and update hook/test paths.
4. Run typecheck, build verification, browser tests, updater tests, plugin validators, and package dry-run.
5. Commit with conventional commits.

### Task 2: Add Doesntbreak CI

**Files:** Create `.github/workflows/ci.yml`; update README.

1. Run dependency installation, typecheck, generated-runtime diff check, tests, JSON validation, and package dry-run on pushes and pull requests.
2. Validate workflow syntax locally and commit.

### Task 3: Add Handoff CI and architecture docs

**Files:** Create `.github/workflows/ci.yml`; modify `README.md`, `CONTRIBUTING.md`.

1. Run updater tests, all fixture validators, JSON parsing, and package dry-run.
2. Document Markdown-first behavior and the existing low-dependency runtime.
3. Commit and verify.

### Task 4: Add ELI5 CI and architecture docs

**Files:** Create `.github/workflows/ci.yml`; modify `README.md`, `CONTRIBUTING.md`.

1. Run updater tests, skill/Codex validation, JSON parsing, and package dry-run.
2. Document why TypeScript is unnecessary for the skill behavior.
3. Commit and verify.

### Task 5: Add TLDR CI and architecture docs

**Files:** Create `.github/workflows/ci.yml`; modify `README.md`, `CONTRIBUTING.md`.

1. Run updater tests, skill/Codex validation, JSON parsing, and package dry-run.
2. Document why TypeScript is unnecessary for the skill behavior.
3. Commit and verify.

### Task 6: Review, release, and install

1. Run independent spec and quality reviews across all four branches.
2. Bump only repositories whose installable package content changed, with final version-only commits.
3. Merge each branch, rerun full gates, push all four main branches without force, and verify remotes.
4. Update local Claude/Codex installations for bumped plugins and confirm enabled versions.
