import assert from 'node:assert/strict';
import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { outcomeExitCode, parseArgs, measureOverflow, run } from '../scripts/responsive-check.mjs';

test('parseArgs applies safe defaults', () => {
  const options = parseArgs(['--target', 'examples/fixed.html']);
  assert.deepEqual(options.widths, [320, 375, 768, 1440]);
  assert.match(options.outputDir, /^\/tmp\//);
});

test('parseArgs rejects invalid widths and targets', () => {
  assert.throws(() => parseArgs(['--target', 'javascript:alert(1)']), /local HTML file or http/);
  assert.throws(() => parseArgs(['--target', 'http://']), /valid http/);
  assert.throws(() => parseArgs(['--target', 'x.html', '--widths', '320,nope']), /positive integers/);
  assert.throws(() => parseArgs(['--target', 'x.html', '--expect', 'maybe']), /pass or fail/);
});

test('measureOverflow reports right and left offenders with nonnegative overflow', () => {
  const result = measureOverflow(320, 318, [
    { selector: 'main', tag: 'main', left: -12, right: 315, width: 327 },
    { selector: 'img.hero', tag: 'img', left: 0, right: 350, width: 350 },
  ]);
  assert.equal(result.overflow, 30);
  assert.equal(result.offender.selector, 'img.hero');
  assert.equal(result.offender.right, 350);
});

test('outcome exit codes support CI and explicit expectations', () => {
  assert.equal(outcomeExitCode(false, null), 0);
  assert.equal(outcomeExitCode(true, null), 1);
  assert.equal(outcomeExitCode(false, 'pass'), 0);
  assert.equal(outcomeExitCode(true, 'pass'), 1);
  assert.equal(outcomeExitCode(true, 'fail'), 0);
  assert.equal(outcomeExitCode(false, 'fail'), 1);
});

test('real Chrome detects broken and accepts fixed fixture', { timeout: 30_000 }, async () => {
  const output = await mkdtemp(join(tmpdir(), 'doesntbreak-test-'));
  const broken = await run(parseArgs([
    '--target', 'examples/broken.html', '--output-dir', join(output, 'broken'), '--expect', 'fail',
  ]), { quiet: true });
  const fixed = await run(parseArgs([
    '--target', 'examples/fixed.html', '--output-dir', join(output, 'fixed'), '--expect', 'pass',
  ]), { quiet: true });

  assert.equal(broken.exitCode, 0);
  assert.ok(broken.results.every((result) => result.overflow > 1));
  assert.equal(fixed.exitCode, 0);
  assert.ok(fixed.results.every((result) => result.overflow <= 1));
  assert.equal((await readdir(join(output, 'broken'))).length, 4);
  assert.equal((await readdir(join(output, 'fixed'))).length, 4);
});
