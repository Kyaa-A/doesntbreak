import assert from 'node:assert/strict';
import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
import { spawn } from 'node:child_process';
import test from 'node:test';
import { outcomeExitCode, parseArgs, measureOverflow, run } from '../scripts/responsive-check.mjs';

test('parseArgs applies safe defaults', () => {
  const options = parseArgs(['--target', 'examples/fixed.html']);
  assert.deepEqual(options.widths, [320, 375, 768, 1440]);
  assert.equal(isAbsolute(options.outputDir), true);
  assert.equal(relative(tmpdir(), options.outputDir).startsWith('..'), false);
  assert.equal(options.settleMs, 100);
});

test('parseArgs rejects invalid widths and targets', () => {
  assert.throws(() => parseArgs(['--target', 'javascript:alert(1)']), /local HTML file or http/);
  assert.throws(() => parseArgs(['--target', 'http://']), /valid http/);
  assert.throws(() => parseArgs(['--target', 'x.html', '--widths', '320,nope']), /positive integers/);
  assert.throws(() => parseArgs(['--target', 'x.html', '--expect', 'maybe']), /pass or fail/);
  assert.throws(() => parseArgs(['--target', 'x.html', '--settle-ms', '-1']), /0 and 10000/);
  assert.throws(() => parseArgs(['--target', 'x.html', '--settle-ms', '10001']), /0 and 10000/);
});

test('measureOverflow reports right and left offenders', () => {
  const right = measureOverflow(320, 318, [
    { selector: 'img.hero', tag: 'img', left: 0, right: 350, width: 350 },
  ]);
  const left = measureOverflow(320, 320, [
    { selector: 'main', tag: 'main', left: -12, right: 315, width: 327 },
  ]);
  assert.equal(right.overflow, 30);
  assert.equal(right.offender.selector, 'img.hero');
  assert.equal(left.overflow, 12);
  assert.equal(left.offender.selector, 'main');
});

test('measureOverflow tolerates exactly one pixel and attributes document overflow', () => {
  const tolerated = measureOverflow(320, 321, []);
  const unattributed = measureOverflow(320, 340, []);
  assert.equal(tolerated.overflow, 1);
  assert.equal(tolerated.offender, null);
  assert.equal(unattributed.offender.kind, 'generated-or-unattributed');
  assert.equal(unattributed.offender.documentWidth, 340);
  assert.equal(unattributed.offender.viewportWidth, 320);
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

test('real Chrome attributes pseudo-element overflow', { timeout: 15_000 }, async () => {
  const fixtureDir = await mkdtemp(join(tmpdir(), 'doesntbreak-pseudo-'));
  const fixture = join(fixtureDir, 'pseudo.html');
  await writeFile(fixture, '<style>body{margin:0}body::after{content:"";display:block;width:500px;height:1px}</style>');
  const result = await run(parseArgs([
    '--target', fixture, '--widths', '320', '--output-dir', join(fixtureDir, 'shots'), '--expect', 'fail',
  ]), { quiet: true });
  assert.equal(result.exitCode, 0);
  assert.equal(result.results[0].status, 'FAIL');
  assert.equal(result.results[0].offender.kind, 'generated-or-unattributed');
});

function executeCli(args) {
  return new Promise((resolveExecution) => {
    const child = spawn(process.execPath, ['scripts/responsive-check.mjs', ...args], { cwd: process.cwd() });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('close', (code) => resolveExecution({ code, stdout, stderr }));
  });
}

test('CLI separates JSONL from summaries and implements outcome exit codes', { timeout: 30_000 }, async () => {
  const output = await mkdtemp(join(tmpdir(), 'doesntbreak-cli-'));
  const passing = await executeCli([
    '--target', 'examples/fixed.html', '--widths', '320', '--output-dir', join(output, 'pass'), '--expect', 'pass',
  ]);
  const expectedFailure = await executeCli([
    '--target', 'examples/broken.html', '--widths', '320', '--output-dir', join(output, 'expected-fail'), '--expect', 'fail',
  ]);
  const unexpected = await executeCli([
    '--target', 'examples/broken.html', '--widths', '320', '--output-dir', join(output, 'unexpected'),
  ]);

  assert.equal(passing.code, 0);
  assert.equal(JSON.parse(passing.stdout.trim()).status, 'PASS');
  assert.match(passing.stderr, /^PASS:/);
  assert.equal(expectedFailure.code, 0);
  assert.equal(JSON.parse(expectedFailure.stdout.trim()).status, 'FAIL');
  assert.match(expectedFailure.stderr, /^FAIL:/);
  assert.equal(unexpected.code, 1);
});

test('CLI exits 2 for bad configuration and HTTP 404', { timeout: 15_000 }, async (context) => {
  const badConfig = await executeCli(['--target', 'missing.html']);
  assert.equal(badConfig.code, 2);
  assert.match(badConfig.stderr, /^ERROR:/);

  const server = createServer((_request, response) => {
    response.writeHead(404, { 'content-type': 'text/html' });
    response.end('<h1>not found</h1><script>console.error("404 diagnostic")</script>');
  });
  await new Promise((resolveListening) => server.listen(0, '127.0.0.1', resolveListening));
  context.after(() => server.close());
  const address = server.address();
  const notFound = await executeCli([
    '--target', `http://127.0.0.1:${address.port}/missing`, '--widths', '320',
  ]);
  assert.equal(notFound.code, 2);
  assert.match(notFound.stderr, /HTTP 404/);
  assert.match(notFound.stderr, /404 diagnostic/);
});
