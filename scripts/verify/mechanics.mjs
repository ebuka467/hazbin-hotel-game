import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { getChromium, installTestSave, testUrl, watchIssues } from './browser.mjs';

const launch = await getChromium();
const browser = await chromium.launch({ executablePath: launch.executablePath, headless: true, args: launch.args });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(90000);
  const issues = watchIssues(page);
  await installTestSave(page);
  await page.goto(testUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__hazbinGame));
  await page.evaluate(() => window.__hazbinGame.renderer.setAnimationLoop(null));

  const report = await page.evaluate(() => {
    const game = window.__hazbinGame;
    const checks = [];
    const ok = (name, pass, detail = '') => {
      checks.push({ name, pass: Boolean(pass), detail });
      if (!pass) throw new Error(`${name}: ${JSON.stringify(detail)}`);
    };
    const step = (seconds) => {
      for (let i = 0; i < Math.ceil(seconds * 60); i++) {
        game.elapsed += 1 / 60;
        if (game.hitStop > 0) {
          game.hitStop -= 1 / 60;
          game.vfx.update(1 / 480, game.camera);
        } else game.fixedUpdate(1 / 60);
      }
    };

    game.startGame('custom');
    game.store.data.selected = 'custom';
    game.store.claimDistrict('downtown');
    ok('Custom Self-Ownership grants rounded +10% Power', game.store.data.power === 132, game.store.data.power);
    for (const id of ['vox', 'rosie', 'velvette', 'angel']) game.store.unlock(id);

    game.startGame('vox');
    game.fastTravel('vee');
    while (game.dialogueActive) game.closeDialogue();
    step(0.1);
    const enemy = game.npcs.activeEnemies().find((npc) => !npc.civilian);
    game.player.teleport(enemy.root.position.clone().add({ x: 0, y: 0, z: 4 }), Math.PI);
    step(0.05);
    game.vfx.clearProjectiles();
    game.player.skillCooldown = 0;
    game.player.queueAction('skill');
    step(0.31);
    const drones = game.vfx.projectiles.filter((projectile) => projectile.shape === 'drone');
    const uprightDrones = drones.every((drone) => drone.mesh.position.clone().set(0, 1, 0).applyQuaternion(drone.mesh.quaternion).y > 0.85);
    ok('Vox signature deploys two upright shark drones', drones.length === 2 && uprightDrones, game.vfx.projectiles.map((projectile) => projectile.shape));
    for (let i = 0; i < 80; i++) game.vfx.spawnProjectile({ position: game.player.position.clone(), velocity: game.player.forward, color: '#fff', damage: 1 });
    ok('Projectile pool hard-caps at 64', game.vfx.projectiles.length === 64, game.vfx.projectiles.length);
    game.vfx.clearProjectiles();
    ok('Projectile clear empties active list', game.vfx.projectiles.length === 0);

    game.startGame('rosie');
    game.fastTravel('downtown');
    while (game.dialogueActive) game.closeDialogue();
    step(0.1);
    const target = game.npcs.activeEnemies().find((npc) => !npc.civilian);
    game.player.teleport(target.root.position.clone().add({ x: 0, y: 0, z: 2 }), Math.PI);
    game.player.health = 100;
    game.player.defenseCooldown = 0;
    game.player.comboStep = 2;
    game.player.comboWindow = 0.5;
    game.player.queueAction('defense');
    step(0.05);
    const defense = game.player.receiveAttack(10, target.root.position, target, false);
    ok('Rosie early perfect input counters instead of sidestep-dodging', defense === 'countered', defense);
    ok('Rosie counter drains 22 HP and resets string', game.player.health === 122 && game.player.comboStep === 0 && game.player.comboWindow === 0, { health: game.player.health, comboStep: game.player.comboStep });

    game.startGame('velvette');
    step(0.05);
    const marked = game.npcs.activeEnemies().find((npc) => !npc.civilian && !npc.dead);
    marked.marked = 5;
    game.hitStop = 0;
    game.player.hitEnemy(marked, 10, { attackKind: 'test' });
    ok('Velvette marked hit-stop extends to 95 ms', Math.abs(game.hitStop - 0.095) < 1e-6, game.hitStop);

    game.startGame('angel');
    step(0.05);
    game.vfx.clearProjectiles();
    game.player.comboStep = 3;
    game.player.executeLight();
    ok('Angel finisher emits exactly one follow-up per string', game.vfx.projectiles.filter((projectile) => projectile.shape === 'orb').length === 1, game.vfx.projectiles.length);

    game.updateSettings({ outlines: false });
    step(0.05);
    ok('Outlines setting reaches every NPC rig', game.npcs.npcs.every((npc) => npc.rig.outlines.every((outline) => !outline.visible)));
    game.updateSettings({ outlines: true });
    game.showTitle(true);
    return checks;
  });

  // The animation loop is intentionally stopped above; dispatch DOM clicks for
  // state/deployment checks and leave live pointer coverage to the smoke pass.
  await page.getByRole('button', { name: /SINNER CREATOR/ }).evaluate((element) => element.click());
  await page.waitForTimeout(200);
  const deploy = page.getByRole('button', { name: /SIGN & DEPLOY/ });
  const creatorDeployInView = await deploy.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= innerHeight;
  });
  await deploy.evaluate((element) => element.click());
  await page.waitForTimeout(200);
  const customDeployed = await page.evaluate(() => window.__hazbinGame.view === 'playing' && window.__hazbinGame.player.definition.id === 'custom');
  await page.evaluate(() => window.__hazbinGame.updateSettings({ audio: true }));
  await page.keyboard.press('KeyM');
  const muteKeyMuted = await page.evaluate(() => !window.__hazbinGame.store.data.settings.audio);

  assert.equal(report.length, 9);
  assert.equal(creatorDeployInView, true);
  assert.equal(customDeployed, true);
  assert.equal(muteKeyMuted, true);
  assert.deepEqual(issues, []);
  console.log(JSON.stringify({ report, creatorDeployInView, customDeployed, muteKeyMuted, issues, passed: 14 }, null, 2));
} finally {
  await browser.close();
}
