import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const repoRoot = resolve(import.meta.dirname, '..');

function npm(...args) {
  return spawnSync('npm', args, { cwd: repoRoot, encoding: 'utf8' });
}

test('strict TypeScript source typechecks and reproduces committed runtime files', async () => {
  const packageJson = JSON.parse(await readFile(resolve(repoRoot, 'package.json'), 'utf8'));
  assert.equal(packageJson.scripts.typecheck, 'tsc --noEmit');
  assert.equal(packageJson.scripts.build, 'tsc');
  assert.equal(packageJson.scripts['check:generated'], 'node tooling/check-generated.mjs');

  const typecheck = npm('run', 'typecheck');
  assert.equal(typecheck.status, 0, typecheck.stderr || typecheck.stdout);

  const generated = npm('run', 'check:generated');
  assert.equal(generated.status, 0, generated.stderr || generated.stdout);
});

test('CI actions use immutable upstream commits', async () => {
  const workflow = await readFile(resolve(repoRoot, '.github/workflows/ci.yml'), 'utf8');
  assert.match(workflow, /actions\/checkout@[0-9a-f]{40} # v4\.4\.0/);
  assert.match(workflow, /actions\/setup-node@[0-9a-f]{40} # v4\.4\.0/);
  assert.doesNotMatch(workflow, /uses: actions\/(?:checkout|setup-node)@v\d/);
});
