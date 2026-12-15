import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { getChromium, installTestSave, testUrl, watchIssues } from './browser.mjs';

// Serve fixtures through Playwright routes rather than Vite's watched root: a
// GLB write during navigation triggers HMR and destroys the execution context.
const fixtureDir = await mkdtemp(join(tmpdir(), 'hazbin-rig-'));
let browser;
try {
  const exporter = fileURLToPath(new URL('./export-rig.mjs', import.meta.url));
  execFileSync(process.execPath, [exporter, fixtureDir], { stdio: 'inherit' });
  const fixtures = new Map(await Promise.all(['test-rig.glb', 'test-prop.glb'].map(async (name) => [name, await readFile(join(fixtureDir, name))])));
  const launch = await getChromium();
  browser = await chromium.launch({ executablePath: launch.executablePath, headless: true, args: launch.args });
  const page = await browser.newPage({ viewport: { width: 900, height: 650 } });
  page.setDefaultTimeout(90000);
  const issues = watchIssues(page);
  await installTestSave(page);
  await page.route('**/__hazbin-test/*.glb', async (route) => {
    const name = route.request().url().split('/').pop();
    const body = fixtures.get(name);
    if (body) await route.fulfill({ status: 200, contentType: 'model/gltf-binary', body });
    else await route.fulfill({ status: 404, body: 'missing fixture' });
  });
  await page.goto(testUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__hazbinGame));
  const result = await page.evaluate(async () => {
    const game = window.__hazbinGame;
    game.renderer.setAnimationLoop(null);
    const { RigAssetLibrary } = await import('/src/game/assets/RigAssetAdapter.ts');
    const lib = new RigAssetLibrary();
    const clips = { idle: 'Idle', run: 'Run', sprint: 'Sprint', fall: 'Fall', light1: 'Light1', light2: 'Light2', light3: 'Light3', light4: 'Light4', heavy: 'Heavy', skill: 'Skill', defense: 'Defense', ultimate: 'Ultimate', hurt: 'Hurt', dead: 'Dead' };
    const rig = await lib.createRig('test', '/__hazbin-test/test-rig.glb', { height: 3.15, clips, demonNode: 'DemonCrown', demonMorph: 'Demon', materials: { Suit: { color: '#c62f4d', thickness: 2 } } });
    game.scene.add(rig.root);
    rig.root.position.set(0, 0, 13);
    rig.root.updateMatrixWorld(true);
    const prop = await lib.attachModule(rig, '/__hazbin-test/test-prop.glb', { socket: 'head' });
    rig.setDemon(true);
    const state = (action, progress) => ({ move: 0, grounded: true, action, progress, comboStep: 0, demon: true, traversal: false, squash: 0 });
    rig.animate(0, 1 / 60, state('idle', 0));
    const light = rig.actions.get('light1');
    rig.animate(0.1, 1 / 60, state('light1', 0.25));
    const quarterTime = light.time;
    rig.animate(0.2, 1 / 60, state('light1', 0.75));
    const threeQuarterTime = light.time;
    rig.animate(0.3, 1 / 60, state('idle', 0));
    rig.animate(0.4, 1 / 60, state('light1', 0.1));
    const replayTime = light.time;
    rig.animate(0.5, 1 / 60, state('idle', 0));
    const loopingTimeScale = rig.actions.get('idle').timeScale;
    const trailOrigin = rig.getTrailOrigin(rig.root.position.clone());
    const source = rig.socketSources.get('trail');
    const expectedTrail = source.getWorldPosition(rig.root.position.clone());
    game.renderer.render(game.scene, game.camera);
    const report = {
      missing: rig.missingClips(),
      outlines: rig.outlines.length,
      materials: rig.materials.length,
      propAttached: rig.root.getObjectById(prop.id) === prop,
      morphMeshes: rig.morphMeshes.length,
      normalizedScrub: Math.abs(quarterTime - 0.25) < 1e-4 && Math.abs(threeQuarterTime - 0.75) < 1e-4,
      oneShotReplayReset: Math.abs(replayTime - 0.1) < 1e-4,
      loopingTimeScale,
      trailSocketError: trailOrigin.distanceTo(expectedTrail),
      programs: game.renderer.info.programs.length,
    };
    rig.dispose();
    await lib.dispose();
    return report;
  });
  assert.deepEqual(result.missing, []);
  assert.equal(result.outlines, 3);
  assert.equal(result.materials, 3);
  assert.equal(result.propAttached, true);
  assert.equal(result.morphMeshes, 1);
  assert.equal(result.normalizedScrub, true);
  assert.equal(result.oneShotReplayReset, true);
  assert.equal(result.loopingTimeScale, 1);
  assert.ok(result.trailSocketError < 1e-5, `trail socket error ${result.trailSocketError}`);
  assert.deepEqual(issues, []);
  console.log(JSON.stringify({ result, issues, passed: 10 }, null, 2));
} finally {
  await browser?.close();
  await rm(fixtureDir, { recursive: true, force: true });
}
