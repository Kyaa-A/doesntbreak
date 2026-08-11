#!/usr/bin/env node

import { accessSync, constants, mkdtempSync, statSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Browser, BrowserContext, BrowserType, Page } from 'playwright-core';

type Expectation = 'pass' | 'fail' | null;

interface CliOptions {
  target: string;
  widths: number[];
  outputDir: string;
  expect: Expectation;
  executablePath: string | null;
  settleMs: number;
}

interface ElementBounds {
  selector: string;
  tag: string;
  left: number;
  right: number;
  width: number;
}

interface OverflowOffender extends ElementBounds {
  amount?: number;
  kind?: 'generated-or-unattributed';
  viewportWidth?: number;
  documentWidth?: number;
  diagnostic?: string;
}

interface CheckResult {
  width: number;
  status: 'PASS' | 'FAIL';
  viewportWidth: number;
  documentWidth: number;
  overflow: number;
  offender: OverflowOffender | null;
  screenshot: string;
  pageErrors: string[];
  consoleErrors: string[];
}

interface RunResult {
  exitCode: number;
  results: CheckResult[];
  outputDir: string;
}

const DEFAULT_WIDTHS = [320, 375, 768, 1440];
const CHROME_PATHS = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];

export function parseArgs(argv: string[]): CliOptions {
  const values: Record<string, string> = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === undefined) throw new Error('Invalid empty argument');
    if (!['--target', '--widths', '--output-dir', '--expect', '--executable-path', '--settle-ms'].includes(argument)) {
      throw new Error(`Unknown argument: ${argument}`);
    }
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`${argument} requires a value`);
    values[argument.slice(2)] = value;
    index += 1;
  }

  if (!values.target) throw new Error('--target is required');
  const isUrl = /^https?:\/\//i.test(values.target);
  if (isUrl) {
    try {
      new URL(values.target);
    } catch {
      throw new Error('--target must be a valid http(s) URL');
    }
  }
  if (!isUrl && !/\.html?$/i.test(values.target)) {
    throw new Error('--target must be a local HTML file or http(s) URL');
  }

  const widths = values.widths
    ? values.widths.split(',').map((value) => Number(value))
    : DEFAULT_WIDTHS;
  if (widths.length === 0 || widths.some((width) => !Number.isInteger(width) || width <= 0)) {
    throw new Error('--widths must be a comma-separated list of positive integers');
  }
  if (values.expect && !['pass', 'fail'].includes(values.expect)) {
    throw new Error('--expect must be pass or fail');
  }
  const settleMs = values['settle-ms'] === undefined ? 100 : Number(values['settle-ms']);
  if (!Number.isInteger(settleMs) || settleMs < 0 || settleMs > 10_000) {
    throw new Error('--settle-ms must be an integer between 0 and 10000');
  }

  const target = isUrl ? values.target : resolve(values.target);
  if (!isUrl) {
    try {
      if (!statSync(target).isFile()) throw new Error();
    } catch {
      throw new Error(`Target file does not exist or is not a file: ${target}`);
    }
  }

  return {
    target,
    widths,
    outputDir: values['output-dir'] ? resolve(values['output-dir']) : mkdtempSync(resolve(tmpdir(), 'doesntbreak-')),
    expect: values.expect as Expectation ?? null,
    executablePath: values['executable-path'] ?? process.env.DOESNTBREAK_CHROME_PATH ?? null,
    settleMs,
  };
}

export function measureOverflow(viewportWidth: number, documentWidth: number, elements: ElementBounds[]): {
  overflow: number;
  offender: OverflowOffender | null;
} {
  const candidates = elements.map((element) => ({
    ...element,
    amount: Math.max(0, element.right - viewportWidth, -element.left),
  }));
  const offender = candidates.sort((left, right) => right.amount - left.amount)[0];
  const elementOverflow = offender?.amount ?? 0;
  const overflow = Math.max(0, documentWidth - viewportWidth, elementOverflow);
  if (overflow <= 1) return { overflow, offender: null };
  if (offender && offender.amount > 1) return { overflow, offender };
  return {
    overflow,
    offender: {
      selector: 'document',
      tag: 'html',
      kind: 'generated-or-unattributed',
      left: 0,
      right: documentWidth,
      width: documentWidth,
      viewportWidth,
      documentWidth,
      diagnostic: 'Inspect pseudo-elements, generated content, and scroll-width contributors.',
    },
  };
}

function findChrome(explicitPath: string | null): string {
  const candidates = explicitPath ? [resolve(explicitPath)] : CHROME_PATHS;
  for (const candidate of candidates) {
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {}
  }
  throw new Error(
    'System Chrome was not found. Install Chrome/Chromium, pass --executable-path, or set DOESNTBREAK_CHROME_PATH.',
  );
}

async function loadChromium(): Promise<BrowserType> {
  try {
    return (await import('playwright-core')).chromium;
  } catch (error: unknown) {
    if (error instanceof Error && 'code' in error && error.code === 'ERR_MODULE_NOT_FOUND') {
      throw new Error('playwright-core is not installed. Run npm install in the doesntbreak plugin directory.');
    }
    throw error;
  }
}

export function outcomeExitCode(hasOverflow: boolean, expectation: Expectation): number {
  if (expectation === 'fail') return hasOverflow ? 0 : 1;
  return hasOverflow ? 1 : 0;
}

export async function run(options: CliOptions, { quiet = false }: { quiet?: boolean } = {}): Promise<RunResult> {
  await mkdir(options.outputDir, { recursive: true });
  const chromium = await loadChromium();
  const browser = await chromium.launch({
    executablePath: findChrome(options.executablePath),
    headless: true,
  });
  const results: CheckResult[] = [];

  try {
    for (const width of options.widths) {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      page.on('pageerror', (error) => pageErrors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
      });

      const location = /^https?:\/\//i.test(options.target)
        ? options.target
        : pathToFileURL(options.target).href;
      const response = await page.goto(location, { waitUntil: 'domcontentloaded', timeout: 15_000 });
      if (response && response.status() >= 400) {
        await page.waitForTimeout(50);
        throw new Error(
          `HTTP ${response.status()} loading ${location}; `
          + `pageErrors=${JSON.stringify(pageErrors)} consoleErrors=${JSON.stringify(consoleErrors)}`,
        );
      }
      await page.evaluate(async (settleMs: number) => {
        await Promise.race([
          document.fonts?.ready ?? Promise.resolve(),
          new Promise((resolveReady) => setTimeout(resolveReady, 1_000)),
        ]);
        await new Promise((resolveReady) => setTimeout(resolveReady, settleMs));
      }, options.settleMs);

      const measured = await page.evaluate(() => {
        function isHorizontallyContained(element: Element): boolean {
          for (let parent = element.parentElement; parent; parent = parent.parentElement) {
            const overflowX = getComputedStyle(parent).overflowX;
            if (['auto', 'scroll', 'hidden', 'clip'].includes(overflowX)) return true;
          }
          return false;
        }
        function selectorFor(element: Element): string {
          if (element.id) return `${element.tagName.toLowerCase()}#${CSS.escape(element.id)}`;
          const classes = [...element.classList].slice(0, 3).map((name) => `.${CSS.escape(name)}`).join('');
          return `${element.tagName.toLowerCase()}${classes}`;
        }
        const elements = [...document.querySelectorAll('*')]
          .filter((element) => {
            const rect = element.getBoundingClientRect();
            return rect.width > 0
              && !isHorizontallyContained(element)
              && (rect.right > window.innerWidth + 1 || rect.left < -1);
          })
          .map((element) => {
            const rect = element.getBoundingClientRect();
            return {
              selector: selectorFor(element),
              tag: element.tagName.toLowerCase(),
              left: Math.round(rect.left * 100) / 100,
              right: Math.round(rect.right * 100) / 100,
              width: Math.round(rect.width * 100) / 100,
            };
          });
        return {
          viewportWidth: window.innerWidth,
          documentWidth: Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth ?? 0),
          elements,
        };
      });
      const overflow = measureOverflow(measured.viewportWidth, measured.documentWidth, measured.elements);
      const screenshot = resolve(options.outputDir, `shot-${width}.png`);
      await page.screenshot({ path: screenshot, fullPage: true });
      await page.close();

      const result: CheckResult = {
        width,
        status: overflow.overflow > 1 ? 'FAIL' : 'PASS',
        viewportWidth: measured.viewportWidth,
        documentWidth: measured.documentWidth,
        overflow: Math.round(overflow.overflow * 100) / 100,
        offender: overflow.offender,
        screenshot,
        pageErrors,
        consoleErrors,
      };
      results.push(result);
      if (!quiet) process.stdout.write(`${JSON.stringify(result)}\n`);
    }
  } finally {
    await browser.close();
  }

  const exitCode = outcomeExitCode(results.some((result) => result.overflow > 1), options.expect);
  if (!quiet) {
    const failing = results.filter((result) => result.status === 'FAIL').map((result) => result.width);
    process.stderr.write(
      failing.length === 0
        ? `PASS: no page-level horizontal overflow at ${options.widths.join(', ')}px. Screenshots: ${options.outputDir}\n`
        : `FAIL: page-level horizontal overflow at ${failing.join(', ')}px. Screenshots: ${options.outputDir}\n`,
    );
  }
  return { exitCode, results, outputDir: options.outputDir };
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  try {
    const result = await run(parseArgs(process.argv.slice(2)));
    process.exitCode = result.exitCode;
  } catch (error: unknown) {
    process.stderr.write(`ERROR: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 2;
  }
}
