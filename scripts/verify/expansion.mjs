import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { getChromium, installTestSave, testUrl, watchIssues } from './browser.mjs';

const launch = await getChromium();
const browser = await chromium.launch({ executablePath: launch.executablePath, headless: true, args: launch.args });
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 820 } });
  page.setDefaultTimeout(90000);
  const issues = watchIssues(page);
  await installTestSave(page);
  await page.goto(testUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__hazbinGame));
  const result = await page.evaluate(async () => {
    const game = window.__hazbinGame;
    game.renderer.setAnimationLoop(null);
    const { CHARACTERS, getCharacter } = await import('/src/game/data/characters.ts');
    const { COMBO_ROUTES } = await import('/src/game/data/combos.ts');
    const checks = [];
    const ok = (name, pass, detail = '') => {
      checks.push({ name, pass: Boolean(pass), detail });
      if (!pass) throw new Error(`${name}: ${JSON.stringify(detail)}`);
    };
    const step = (seconds, beforeFrame) => {
      for (let i = 0; i < Math.ceil(seconds * 60); i += 1) {
        beforeFrame?.(i);
        game.elapsed += 1 / 60;
        if (game.hitStop > 0) {
          game.hitStop -= 1 / 60;
          game.vfx.update(1 / 480, game.camera);
        } else game.fixedUpdate(1 / 60);
      }
    };
    const ids = [...Object.keys(CHARACTERS), 'custom'];
    const dataValid = ids.every((id) => {
      const definition = getCharacter(id, game.store.data.custom);
      const route = COMBO_ROUTES[id];
      return route.moves.length === 5 && new Set(route.moves).size === 5
        && route.branch.input.includes('2–4') && route.finisher.length > 20
        && definition.comboDamage.length === 5
        && definition.comboDamage.every((damage, index) => damage > 0 && (index === 0 || damage > definition.comboDamage[index - 1]));
    });
    ok('All 14 fighters have five unique named beats, rising damage and accurate branch copy', dataValid);

    const setup = (id) => {
      game.store.unlock(id);
      game.startGame(id);
      game.fastTravel('downtown');
      while (game.dialogueActive) game.closeDialogue();
      step(0.08);
      const enemy = game.npcs.activeEnemies().find((npc) => !npc.dead && !npc.civilian);
      for (const other of game.npcs.activeEnemies()) if (other !== enemy) other.root.visible = false;
      enemy.health = enemy.maxHealth = 5000;
      enemy.moveSpeed = 0;
      enemy.attackCooldown = 999;
      enemy.velocity.set(0, 0, 0);
      enemy.marked = 0; enemy.slow = 0; enemy.stun = 0;
      game.player.teleport(enemy.root.position.clone().add({ x: 0, y: 0, z: 2.65 }), Math.PI);
      game.player.invulnerable = 999;
      game.player.demon = false;
      game.player.rig.setDemon(false);
      game.player.modifiers = { bonusHealth: 0, damage: 1, cooldown: 1, lifesteal: 0, ultimateGain: 1 };
      game.hitStop = 0;
      step(0.04);
      game.hitStop = 0;
      return enemy;
    };
    const holdTarget = (enemy, distance = 2.4) => () => {
      if (enemy.dead) return;
      enemy.root.position.copy(game.player.position).addScaledVector(game.player.forward, distance);
      enemy.velocity.set(0, 0, 0);
    };

    // Drive Charlie through real buffered input, contact frames and hit-stop.
    const charlie = setup('charlie');
    const hits = [];
    const queued = new Set();
    let healedOnFourth = false;
    let fifthProjectiles = 0;
    game.player.queueAction('light');
    for (let frame = 0; frame < 360 && hits.length < 5; frame += 1) {
      holdTarget(charlie)();
      if (game.player.comboStep === 3 && game.player.action === 'light' && !game.player.hitDone) game.player.health = game.player.maxHealth - 20;
      const healthBefore = game.player.health;
      const wasHit = game.player.hitDone;
      const action = game.player.action;
      const beat = game.player.comboStep;
      const enemyBefore = charlie.health;
      step(1 / 60);
      if (action === 'light' && !wasHit && game.player.hitDone && game.player.comboStep === beat) {
        hits.push({ beat, damage: enemyBefore - charlie.health });
        if (beat === 3) healedOnFourth = game.player.health > healthBefore;
        if (beat === 4) fifthProjectiles = game.vfx.projectiles.length;
      }
      if (game.player.action === 'light' && game.player.comboStep < 4 && game.player.actionTime >= game.player.hitTime * 0.85 && !queued.has(game.player.comboStep + 1)) {
        queued.add(game.player.comboStep + 1);
        game.player.queueAction('light');
      }
    }
    step(0.7, holdTarget(charlie));
    ok('Buffered J string executes all five contact frames in order', hits.map((hit) => hit.beat).join(',') === '0,1,2,3,4', hits);
    ok('Five-hit route deals exact configured beat damage', hits.every((hit) => Math.abs(hit.damage - CHARACTERS.charlie.comboDamage[hit.beat]) < 1e-5), hits);
    ok('Fourth beat retains Charlie heal and fifth launches homing fireworks', healedOnFourth && fifthProjectiles >= 3, { healedOnFourth, fifthProjectiles });
    game.player.queueAction('light'); step(0.04);
    ok('Completed fifth beat closes the old window and next J starts a fresh string', game.player.currentAction === 'light0', game.player.combatSnapshot);

    // Every cancel depth works both from an active light and from its recovery window.
    const branchTarget = setup('custom');
    const branches = [];
    for (const branch of [1, 2, 3]) {
      game.player.action = 'idle'; game.player.comboStep = branch; game.player.comboWindow = 0;
      game.player.startLight(branch);
      step(game.player.hitTime + 0.07, holdTarget(branchTarget));
      game.hitStop = 0; step(0.06, holdTarget(branchTarget));
      game.player.queueAction('heavy'); step(0.03);
      const cancelled = game.player.currentAction === `branch${branch}`;
      step(0.75, holdTarget(branchTarget));
      const windowOpen = game.player.action === 'idle' && game.player.comboStep === branch && game.player.comboWindow > 0;
      game.player.queueAction('light'); step(0.03);
      const resumed = game.player.currentAction === `light${branch + 1}`;
      branches.push({ branch, cancelled, windowOpen, resumed });
      game.player.action = 'idle'; game.player.buffers.clear(); game.hitStop = 0;
    }
    ok('Active light beats 2–4 cancel into their distinct heavy branches', branches.every((entry) => entry.cancelled), branches);
    ok('Every heavy branch preserves the beat and J resumes the following light', branches.every((entry) => entry.windowOpen && entry.resumed), branches);
    game.player.action = 'idle'; game.player.comboStep = 0; game.player.comboWindow = 0.5; game.player.buffers.clear();
    game.player.queueAction('heavy'); step(0.03);
    ok('K on the opening beat remains a raw launcher instead of a false branch', game.player.currentAction === 'heavy' && game.player.heavyBranch === 0, game.player.currentAction);

    // Carmilla's exorcist passive, extra jump, skill and fifth-hit defense refund.
    const carmillaTarget = setup('carmilla');
    carmillaTarget.role = 'guard'; carmillaTarget.stun = 0; carmillaTarget.marked = 0;
    const balletNormal = game.player.hitEnemy(carmillaTarget, 10, { attackKind: 'test' });
    game.hitStop = 0; carmillaTarget.role = 'exorcist'; carmillaTarget.stun = 0;
    const balletExorcist = game.player.hitEnemy(carmillaTarget, 10, { attackKind: 'test' });
    game.hitStop = 0;
    ok('Carmilla deals 55% bonus angelic-steel damage to exorcists', Math.abs(balletExorcist / balletNormal - 1.55) < 1e-5, { balletNormal, balletExorcist });
    game.player.action = 'idle'; game.player.position.set(0, 0, -176); game.player.grounded = true; game.player.coyote = 0.12; game.player.airJumps = 1; game.player.buffers.clear();
    game.player.queueAction('jump'); step(1 / 60);
    const firstJump = game.player.verticalVelocity;
    step(0.16);
    game.player.queueAction('jump'); step(1 / 60);
    const secondJump = game.player.verticalVelocity;
    ok('Carmilla performs a real second aerial ballet jump', firstJump > 9.2 && secondJump > 7.9 && game.player.airJumps === 0 && !game.player.grounded, { firstJump, secondJump });
    game.player.position.copy(carmillaTarget.root.position).add({ x: 0, y: 0, z: 2.5 }); game.player.rig.root.rotation.y = Math.PI;
    game.player.position.y = 0; game.player.grounded = true; game.player.verticalVelocity = 0; game.player.action = 'idle';
    game.player.defenseCooldown = 3; game.player.startLight(4);
    step(0.31, holdTarget(carmillaTarget));
    ok('Carmilla fifth showstopper refunds defense cooldown', game.player.defenseCooldown < 1.75, game.player.defenseCooldown);
    game.player.action = 'idle'; game.player.skillCooldown = 0; game.player.buffers.clear(); game.hitStop = 0;
    const danceBefore = carmillaTarget.health;
    game.player.queueAction('skill'); step(0.34, holdTarget(carmillaTarget, 2.2));
    ok('Carmilla bladeDance signature damages nearby rivals and enters cooldown', carmillaTarget.health < danceBefore && game.player.skillCooldown > 4, { damage: danceBefore - carmillaTarget.health, cooldown: game.player.skillCooldown });

    // Zestial's fear/slow scaling, conjuration, barrier and towering four-arm rig.
    const zestialTarget = setup('zestial');
    zestialTarget.slow = 0; zestialTarget.state = 'chase'; zestialTarget.stun = 0;
    const elderNormal = game.player.hitEnemy(zestialTarget, 10, { attackKind: 'test' });
    game.hitStop = 0; zestialTarget.slow = 2; zestialTarget.stun = 0;
    const elderSlowed = game.player.hitEnemy(zestialTarget, 10, { attackKind: 'test' });
    game.hitStop = 0;
    ok('Zestial deals 20% bonus damage to slowed or fleeing prey', Math.abs(elderSlowed / elderNormal - 1.2) < 1e-5, { elderNormal, elderSlowed });
    game.player.action = 'idle'; game.player.skillCooldown = 0; game.player.buffers.clear(); zestialTarget.slow = 0;
    const magicBefore = zestialTarget.health;
    game.player.queueAction('skill'); step(0.32, holdTarget(zestialTarget, 3));
    ok('Zestial ancientMagic signature damages and slows a conjured area', zestialTarget.health < magicBefore && zestialTarget.slow > 3 && game.player.skillCooldown > 5, { damage: magicBefore - zestialTarget.health, slow: zestialTarget.slow });
    game.player.action = 'idle'; game.player.defenseCooldown = 0; game.player.buffers.clear();
    game.player.queueAction('defense'); step(0.05);
    ok('Zestial cloak defense opens a reflecting barrier window', game.player.action === 'defense' && game.player.isReflecting, game.player.combatSnapshot);
    ok('Zestial has four articulated arms and towers over Alastor', game.player.rig.extraArms.length === 2 && game.player.rig.extraElbows.length === 2 && game.player.rig.height > 3.8, game.player.rig.height);

    // Autonomous companion AI and synchronized fifth-hit contracts.
    const companions = [];
    for (const id of ['vox', 'alastor', 'pentious']) {
      const enemy = setup(id);
      const expectedCount = CHARACTERS[id].companion.count;
      const seenStates = new Set();
      const seenStatuses = new Set();
      const before = enemy.health;
      for (let frame = 0; frame < 250; frame += 1) {
        step(1 / 60);
        for (const unit of game.player.companionDebug) seenStates.add(unit.state);
        seenStatuses.add(game.player.combatSnapshot.companion?.status);
      }
      const autoDamage = before - enemy.health;
      const autoAttacks = game.player.combatSnapshot.companion?.attacks ?? 0;
      const snapshot = game.player.combatSnapshot.companion;
      ok(`${CHARACTERS[id].companion.name} persist, acquire targets and deal real assist damage`, autoDamage > 0 && autoAttacks >= expectedCount && game.player.companionDebug.length === expectedCount, { autoDamage, autoAttacks, units: game.player.companionDebug });
      ok(`${CHARACTERS[id].companion.name} HUD state follows winding, attack and recovery AI`, seenStates.has('winding') && seenStates.has('attacking') && seenStates.has('recovering') && seenStatuses.size >= 3 && snapshot?.status !== 'FOLLOWING', { states: [...seenStates], statuses: [...seenStatuses] });
      enemy.root.position.copy(game.player.position).addScaledVector(game.player.forward, 3);
      enemy.velocity.set(0, 0, 0); enemy.health = enemy.maxHealth = 5000;
      game.vfx.clearProjectiles(); game.hitStop = 0;
      for (const unit of game.player.companions.units) { unit.state = 'recovering'; unit.stateTime = 1; unit.cooldown = 5; unit.target = null; }
      const priorAttacks = game.player.companionDebug.map((unit) => unit.attacks);
      game.player.action = 'idle'; game.player.assistTarget = enemy; game.player.assistTargetTimer = 3;
      game.player.startLight(4);
      step(0.05);
      const recalled = game.player.companions.units.every((unit) => unit.style === 'showstopper' && unit.state !== 'recovering');
      step(1.35);
      const newAttacks = game.player.companionDebug.map((unit) => unit.attacks);
      ok(`${CHARACTERS[id].companion.name} fifth hit recalls the whole contract for a showstopper`, recalled && newAttacks.every((count, index) => count > priorAttacks[index]), { recalled, priorAttacks, newAttacks });
      game.updateSettings({ outlines: false });
      const outlinesOff = game.player.companions.units.every((unit) => unit.visual.rig.outlines.every((outline) => !outline.visible));
      game.updateSettings({ outlines: true });
      companions.push({ id, autoDamage, autoAttacks, outlinesOff });
    }
    ok('Outline settings propagate to every companion rig', companions.every((entry) => entry.outlinesOff), companions);
    const detached = [...game.player.companions.group.children];
    game.player.setCharacter(CHARACTERS.charlie);
    ok('Swapping to a solo fighter detaches and clears every companion root', detached.every((root) => root.parent === null) && game.player.companionDebug.length === 0 && game.player.combatSnapshot.companion === null);

    // Prepare a live companion HUD snapshot for DOM assertions outside evaluate.
    game.store.unlock('vox'); game.startGame('vox'); game.emitSnapshot();
    return { checks, hits, branches, companions };
  });

  await page.waitForTimeout(150);
  const hudText = await page.locator('.companion-readout').innerText();
  const hudValid = hudText.includes('Shok.wav') && hudText.includes('SOUL CONTRACT') && !hudText.includes('FOLLOWING')
    && await page.locator('.companion-cooldown i').count() === 1;
  await page.evaluate(() => {
    const game = window.__hazbinGame;
    for (const id of ['charlie','alastor','lucifer','vox','rosie','valentino','velvette','vaggie','angel','husk','pentious','carmilla','zestial']) game.store.unlock(id);
    game.openRoster();
  });
  await page.waitForTimeout(150);
  const rosterCards = await page.locator('.roster-card').count();
  assert.equal(result.checks.length, 27);
  assert.equal(hudValid, true, hudText);
  assert.equal(rosterCards, 14);
  assert.deepEqual(issues, []);
  console.log(JSON.stringify({ ...result, hudValid, rosterCards, issues, passed: result.checks.length + 4 }, null, 2));
} finally {
  await browser.close();
}
