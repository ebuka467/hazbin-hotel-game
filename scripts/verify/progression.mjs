import { chromium } from 'playwright-core';
import { getChromium, installTestSave, testUrl, watchIssues } from './browser.mjs';

const launch = await getChromium();
const browser = await chromium.launch({ executablePath: launch.executablePath, headless: true, args: launch.args });
try {
const page = await browser.newPage({ viewport: { width: 1100, height: 700 }, deviceScaleFactor: 1 });
page.setDefaultTimeout(90000);
const errors = watchIssues(page);
await installTestSave(page);
await page.goto(testUrl, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => Boolean(window.__hazbinGame));
await page.evaluate(() => window.__hazbinGame.renderer.setAnimationLoop(null));
await page.waitForTimeout(800);

const result = await page.evaluate(async () => {
  const g = window.__hazbinGame;
  const report = { assertions: [], routes: [] };
  const ok = (name, condition, detail = '') => { report.assertions.push({ name, pass: Boolean(condition), detail }); if (!condition) throw new Error(`ASSERT ${name}: ${detail}`); };
  const ACTIONS = ['light','heavy','skill','defense','jump','ultimate','interact'];
  const advance = (seconds) => {
    const count = Math.ceil(seconds * 60);
    for (let i = 0; i < count; i++) {
      const dt = 1 / 60;
      g.elapsed += dt;
      if (g.view === 'playing' && !g.dialogueActive) {
        for (const action of ACTIONS) {
          if (!g.input.consume(action)) continue;
          if (action === 'interact') g.interactQueued = true;
          else g.player.queueAction(action);
        }
        if (g.hitStop > 0) { g.hitStop -= dt; g.vfx.update(dt * .08, g.camera); }
        else g.fixedUpdate(dt);
      }
    }
  };
  const clearDialogue = () => { let n = 0; while (g.dialogueActive && n++ < 20) g.closeDialogue(); };
  const travel = (id) => { g.fastTravel(id); clearDialogue(); advance(.15); report.routes.push({ id, district: g.activeDistrict.id, pos: g.player.position.toArray().map(n => +n.toFixed(1)) }); };
  const defeat = (enemy) => {
    if (!enemy || enemy.dead) return;
    g.player.position.set(enemy.root.position.x, 0, enemy.root.position.z + 2);
    g.npcs.damage(enemy, 99999, g.player.position, { hitStop: false });
    advance(.05);
  };

  g.startGame('charlie');
  advance(.1);
  ok('Hotel is safe spawn', g.activeDistrict.id === 'hotel', g.activeDistrict.id);
  g.player.position.set(4.8, 0, 5.6);
  advance(.1);
  g.triggerAction('interact');
  advance(.05);
  ok('Hotel briefing opens', g.dialogueActive);
  clearDialogue();
  ok('Briefing unlocks Vaggie', g.store.data.briefingComplete && g.store.data.unlocked.includes('vaggie'));
  const beforePause = g.player.position.toArray();
  g.pause();
  g.openRoster();
  g.previewCharacter('charlie');
  g.closeOverlay();
  ok('Roster returns to pause', g.view === 'paused');
  g.resume();
  ok('Pause roster restores transform', g.player.position.toArray().every((v, i) => Math.abs(v - beforePause[i]) < 1e-5));

  g.store.recordCombo(8);

  for (const [district, expected] of [['downtown', 'alastor'], ['cannibal', 'rosie'], ['vee', 'vox'], ['carmine', 'pentious']]) {
    travel(district);
    const tower = g.world.towers.get(district);
    ok(`${district} tower spawned`, Boolean(tower));
    g.damageTower(tower, 9999);
    const guardResult = tower.destroyed ? 'destroyed' : tower.shielded ? 'shielded' : 'hit';
    ok(`${district} shield requires guards`, guardResult === 'shielded', guardResult);
    for (const guard of g.npcs.aliveGuards(district)) defeat(guard);
    advance(.1);
    ok(`${district} shield drops`, !tower.shielded);
    g.damageTower(tower, 99999);
    g.hitStop = 0; g.pendingLieutenant.delay = 0;
    advance(.1);
    const lieutenant = g.npcs.getLieutenant(district);
    ok(`${district} tower destroyed spawns lieutenant`, lieutenant?.district === district, lieutenant?.id);
    defeat(lieutenant);
    g.player.position.copy(tower.position);
    advance(.15);
    g.triggerAction('interact');
    advance(.05);
    clearDialogue();
    advance(.1);
    ok(`${district} claimed`, g.store.data.claimed.includes(district));
    ok(`${district} unlocks ${expected}`, g.store.data.unlocked.includes(expected));
  }
  ok('Carmine contract also unlocks Carmilla', g.store.data.unlocked.includes('carmilla'));
  ok('First turf unlocks Husk', g.store.data.unlocked.includes('husk'));
  ok('Combo unlocks Angel Dust', g.store.data.unlocked.includes('angel'));
  ok('District Power unlocks Velvette', g.store.data.unlocked.includes('velvette'), `${g.store.data.power} Power`);

  travel('vee');
  let passes = 0;
  while ((g.store.data.killsByDistrict.vee ?? 0) < 8 && passes++ < 2) {
    const targets = g.npcs.activeEnemies().filter(n => n.district === 'vee');
    for (const enemy of targets) defeat(enemy);
    if ((g.store.data.killsByDistrict.vee ?? 0) < 8) {
      // Stream a fresh outer-block pack in a claimed district if needed.
      g.store.data.claimed = g.store.data.claimed.filter(id => id !== 'vee');
      g.npcs.ensureDistrict('vee');
    }
  }
  ok('Eight Vee enforcer kills unlock Valentino', g.store.data.unlocked.includes('valentino'), `${g.store.data.killsByDistrict.vee} kills`);
  if (!g.store.data.claimed.includes('vee')) g.store.data.claimed.push('vee');

  travel('border');
  const borderTower = g.world.towers.get('border');
  g.player.position.copy(borderTower.position);
  advance(.1);
  g.triggerAction('interact');
  advance(.05);
  ok('Extermination survival active', g.extermination?.active && g.extermination.time > 59);
  for (let tick = 0; tick < 62 * 6 && g.extermination?.active; tick++) {
    g.player.invulnerable = 2;
    advance(1 / 6);
    for (const enemy of g.npcs.activeEnemies().filter(n => n.isEventEnemy)) defeat(enemy);
  }
  clearDialogue();
  ok('Border claimed and Lucifer unlocked', g.store.data.claimed.includes('border') && g.store.data.unlocked.includes('lucifer'));
  ok('600+ Power unlocks Zestial', g.store.data.power >= 600 && g.store.data.unlocked.includes('zestial'), `${g.store.data.power} Power`);
  const canon = ['charlie','alastor','lucifer','vox','rosie','valentino','velvette','vaggie','angel','husk','pentious','carmilla','zestial'];
  ok('Entire canon roster free-unlocked', canon.every(id => g.store.data.unlocked.includes(id)), g.store.data.unlocked.join(','));

  g.store.data.souls = 500;
  const hpBefore = g.player.maxHealth;
  ok('Upgrade purchase succeeds', g.store.purchaseUpgrade('vitality', 100));
  g.startGame('charlie');
  ok('Vitality applies to runtime player', g.player.maxHealth === hpBefore + 25, `${hpBefore} -> ${g.player.maxHealth}`);
  ok('Save round-trip preserves claims', JSON.parse(localStorage.getItem('hazbin-ascension-save-v1')).claimed.length === 5);
  const liveSave = localStorage.getItem('hazbin-ascension-save-v1');
  localStorage.setItem('hazbin-ascension-save-v1', JSON.stringify({ version: 1, selected: 'charlie', unlocked: ['charlie', 'custom'], power: 650, claimed: ['carmine'], briefingComplete: true }));
  const { ProgressionStore } = await import('/src/game/systems/ProgressionStore.ts');
  const migrated = new ProgressionStore();
  const persistedMigration = JSON.parse(localStorage.getItem('hazbin-ascension-save-v1')).unlocked;
  ok('Existing saves reconcile Carmine and 600-Power Overlord unlocks immediately', ['carmilla', 'zestial'].every((id) => migrated.data.unlocked.includes(id) && persistedMigration.includes(id)), migrated.data.unlocked);
  localStorage.setItem('hazbin-ascension-save-v1', liveSave);

  const roster = [];
  for (const id of canon) {
    g.startGame(id);
    advance(.05);
    g.player.ultimate = 100;
    g.player.queueAction('ultimate');
    advance(.05);
    roster.push({ id, demon: g.player.demon, skill: g.player.definition.skill.name });
  }
  ok('All 13 Full Demon forms activate', roster.every(r => r.demon));

  travel('downtown');
  g.player.invulnerable = 0;
  g.player.demon = false;
  g.player.receiveAttack(99999, g.player.position.clone().add({ x: 0, y: 0, z: 1 }), null);
  ok('Lethal damage enters death state', g.player.dead);
  g.respawn();
  advance(.1);
  ok('Respawn returns to Hotel at full health', !g.player.dead && g.activeDistrict.id === 'hotel' && g.player.health === g.player.maxHealth);

  report.store = { power: g.store.data.power, souls: g.store.data.souls, claimed: g.store.data.claimed, unlocked: g.store.data.unlocked };
  report.roster = roster;
  return report;
});
result.passed = result.assertions.length;
console.log(JSON.stringify(result, null, 2));
console.log('console/page issues', errors.length);
if (errors.length || result.assertions.some(a => !a.pass)) process.exitCode = 2;
} finally {
  await browser.close();
}
