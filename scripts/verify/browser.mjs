import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/**
 * Resolve Chromium for deterministic WebGL2 smoke tests.
 * Local Playwright installations work directly; serverless sandboxes can use
 * @sparticuz/chromium, optionally with its extracted Amazon Linux libraries.
 */
export async function getChromium() {
  if (process.env.CHROMIUM_PATH) {
    return { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };
  }
  try {
    require.resolve('@sparticuz/chromium');
    const { default: Chromium } = await import('@sparticuz/chromium');
    Chromium.setGraphicsMode = true;
    return {
      executablePath: await Chromium.executablePath(),
      args: Chromium.args.filter((arg) => arg !== '--in-process-gpu'),
    };
  } catch {
    const { chromium } = await import('playwright-core');
    const executablePath = chromium.executablePath();
    if (!existsSync(executablePath)) {
      throw new Error('No Chromium found. Run `npx playwright install chromium`, set CHROMIUM_PATH, or install @sparticuz/chromium.');
    }
    return { executablePath, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] };
  }
}

export const testUrl = process.env.HAZBIN_TEST_URL ?? 'http://127.0.0.1:5173/';

export function watchIssues(page) {
  const issues = [];
  page.on('pageerror', (error) => issues.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') issues.push(message.text());
  });
  return issues;
}

export async function installTestSave(page) {
  await page.addInitScript(() => {
    localStorage.setItem('hazbin-ascension-save-v1', JSON.stringify({
      version: 1,
      settings: { quality: 'performance', bloom: false, audio: false, music: false },
    }));
  });
}
