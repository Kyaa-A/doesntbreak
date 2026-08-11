# Four-Skill Tooling Design

Keep `handoff`, `doesntbreak`, `eli5`, and `tldr` as four independently versioned and installed repositories.

Use TypeScript only where executable complexity warrants it. Doesntbreak will own typed source for its browser checker and update checker while publishing compiled, dependency-light JavaScript for plugin users. Handoff keeps its proven shell/JavaScript tooling until a behavior change creates a migration reason. ELI5 and TLDR remain Markdown-first.

Every repository gets an independent GitHub Actions gate and README architecture/testing guidance. CI verifies tests, manifests, packaging, and generated artifacts where relevant. Existing skill behavior and update-notification contracts remain unchanged.
