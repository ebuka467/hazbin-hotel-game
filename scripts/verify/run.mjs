import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { testUrl } from './browser.mjs';

async function isReady() {
  try {
    const response = await fetch(testUrl, { signal: AbortSignal.timeout(1500) });
    return response.ok;
  } catch {
    return false;
  }
}

let server;
try {
  if (!(await isReady())) {
    if (process.env.HAZBIN_TEST_URL) throw new Error(`HAZBIN_TEST_URL is not reachable: ${testUrl}`);
    const url = new URL(testUrl);
    const port = url.port || '5173';
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '0.0.0.0', '--port', port, '--strictPort'], {
      stdio: ['ignore', 'pipe', 'inherit'],
      env: process.env,
    });
    server.stdout.on('data', (chunk) => process.stdout.write(`[verify server] ${chunk}`));
    const deadline = Date.now() + 45000;
    while (!(await isReady())) {
      if (server.exitCode !== null) throw new Error(`Vite exited with code ${server.exitCode} before verification.`);
      if (Date.now() > deadline) throw new Error('Timed out waiting for the verification Vite server.');
      await delay(250);
    }
  }

  const breakdown = [];
  for (const suite of ['progression.mjs', 'mechanics.mjs', 'expansion.mjs', 'rig.mjs', 'polish.mjs']) {
    const path = fileURLToPath(new URL(`./${suite}`, import.meta.url));
    const code = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [path], { stdio: ['ignore', 'pipe', 'inherit'], env: process.env });
      let output = '';
      child.stdout.on('data', (chunk) => { output += chunk; process.stdout.write(chunk); });
      child.once('error', reject);
      child.once('exit', (exitCode, signal) => {
        if (signal) { reject(new Error(`${suite} terminated by ${signal}`)); return; }
        const matches = [...output.matchAll(/"passed"\s*:\s*(\d+)/g)];
        if (exitCode === 0 && matches.length) breakdown.push({ suite: suite.replace('.mjs', ''), passed: Number(matches.at(-1)[1]) });
        resolve(exitCode ?? 1);
      });
    });
    if (code !== 0) throw new Error(`${suite} failed with exit code ${code}.`);
  }
  const total = breakdown.reduce((sum, entry) => sum + entry.passed, 0);
  console.log(`\nVerification complete: ${breakdown.map((entry) => `${entry.passed} ${entry.suite}`).join(' + ')} (${total} total).`);
} finally {
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await Promise.race([
      new Promise((resolve) => server.once('exit', resolve)),
      delay(3000).then(() => server.kill('SIGKILL')),
    ]);
  }
}
