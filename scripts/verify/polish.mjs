import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { getChromium, installTestSave, testUrl, watchIssues } from './browser.mjs';

const launch = await getChromium();
let browser;
try {
  browser = await chromium.launch({ executablePath: launch.executablePath, headless: true, args: launch.args });
  const page = await browser.newPage({ viewport: { width: 480, height: 320 } });
  page.setDefaultTimeout(120000);
  const issues = watchIssues(page);
  await installTestSave(page);
  await page.goto(testUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__hazbinGame));
  const result = await page.evaluate(async () => {
    const game = window.__hazbinGame;
    game.renderer.setAnimationLoop(null);
    const THREE = await import('/node_modules/.vite/deps/three.js');
    const { createCharacterRig, createNPCRig } = await import('/src/game/entities/CharacterFactory.ts');
    const { CHARACTERS, getCharacter } = await import('/src/game/data/characters.ts');
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1.5, 0.1, 50);
    camera.position.set(0, 2.1, 7);
    camera.lookAt(0, 1.6, 0);
    const failures = [];
    const overlayRigs = [];
    const maxBaseMeshes = [];
    const visibleBaseMeshes = [];
    const outlineCounts = [];
    const routeDiversity = [];

    const exercise = (rig, label) => {
      const hero = !label.startsWith('npc') && !label.startsWith('warmup-');
      const visibleExpressionCount = () => rig.expressionMeshes.filter((mesh) => {
        let visible = true;
        for (let node = mesh; node && node !== rig.root; node = node.parent) visible &&= node.visible;
        return visible;
      }).length;
      scene.add(rig.root);
      let baseMeshes = 0;
      rig.root.traverse((node) => { if (node.isMesh && node.userData.ownedByRig) baseMeshes += 1; });
      maxBaseMeshes.push(baseMeshes);
      rig.setDemon(false);
      const normalExpressionMeshes = visibleExpressionCount();
      if (hero) {
        if (!rig.expressionMeshes.length || normalExpressionMeshes < 1) failures.push({ label, expressions: 'no visible procedural face morph' });
        for (const mesh of rig.expressionMeshes) {
          const dictionary = mesh.morphTargetDictionary ?? {};
          const morphs = mesh.geometry.morphAttributes.position ?? [];
          const base = mesh.geometry.getAttribute('position');
          if (dictionary.Express !== 0 || dictionary.Blink !== 1 || morphs.length !== 2 || morphs[0]?.name !== 'Express' || morphs[1]?.name !== 'Blink') {
            failures.push({ label, expressions: 'semantic morph contract', dictionary, morphs: morphs.length });
            continue;
          }
          for (const morph of morphs) {
            let changed = 0;
            if (morph.count !== base.count) failures.push({ label, expressions: 'morph vertex count' });
            for (let i = 0; i < base.array.length; i++) {
              if (!Number.isFinite(morph.array[i])) { failures.push({ label, expressions: 'non-finite morph' }); break; }
              if (Math.abs(morph.array[i] - base.array[i]) > 1e-5) changed++;
            }
            if (!changed) failures.push({ label, expressions: `${morph.name} has no deformation` });
          }
          const influences = mesh.morphTargetInfluences;
          const state = { move: 0, grounded: true, progress: 0.44, comboStep: 0, traversal: false, squash: 0 };
          influences.fill(0);
          rig.updateExpressions(0.2, 1, { ...state, action: 'ultimate', demon: true });
          if (!(influences[0] > 0.99) || Math.abs(influences[1]) > 1e-6) failures.push({ label, expressions: 'Express is not independent', influences: [...influences] });
          influences.fill(0);
          const offset = (rig.height * 0.137) % 1;
          const phase = ((0.9825 - offset) % 1 + 1) % 1;
          rig.updateExpressions(phase / 0.41, 1, { ...state, action: 'idle', progress: 0, demon: false });
          if (Math.abs(influences[0]) > 1e-6 || !(influences[1] > 0.99)) failures.push({ label, expressions: 'Blink is not independent', influences: [...influences] });
          influences.fill(0);
        }
      }
      const countVisible = (node, parentVisible = true) => {
        const visible = parentVisible && node.visible;
        return (visible && node.isMesh && node.userData.ownedByRig ? 1 : 0)
          + node.children.reduce((sum, child) => sum + countVisible(child, visible), 0);
      };
      visibleBaseMeshes.push(countVisible(rig.root));
      outlineCounts.push(rig.outlines.length);
      if (rig.demonOverlays.some((overlay) => overlay.visible)) failures.push({ label, overlay: 'visible in normal form' });
      rig.setDemon(true);
      if (hero && visibleExpressionCount() < normalExpressionMeshes) failures.push({ label, expressions: 'demon form hid the base face' });
      if (rig.demonOverlays.some((overlay) => !overlay.visible)) failures.push({ label, overlay: 'hidden in demon form' });
      if (rig.demonOverlays.length && !label.startsWith('warmup')) overlayRigs.push(label);
      const routeSignatures = new Set();
      const actions = ['idle', 'light0', 'light1', 'light2', 'light3', 'light4', 'branch1', 'branch2', 'branch3', 'heavy', 'skill', 'ultimate', 'defense', 'hurt'];
      for (const demon of [false, true]) {
        rig.setDemon(demon);
        actions.forEach((action, index) => {
          rig.root.position.y = action === 'ultimate' ? 3 : 0;
          rig.animate(index * 0.13 + 1, 1 / 30, {
            move: action === 'idle' ? 1 : 0, grounded: action !== 'ultimate', action, progress: 0.45,
            comboStep: action.startsWith('light') ? Number(action.slice(5)) : 0, demon, traversal: action === 'skill', squash: 0,
          });
          if (!demon && !label.startsWith('npc') && !label.startsWith('warmup') && (action.startsWith('light') || action.startsWith('branch'))) {
            const joints = [rig.leftArm, rig.rightArm, rig.leftElbow, rig.rightElbow, rig.leftLeg, rig.rightLeg, rig.leftKnee, rig.rightKnee, rig.hips];
            routeSignatures.add(JSON.stringify(joints.map((joint) => joint.rotation.toArray().slice(0, 3).map((value) => Number(value.toFixed(3))))));
          }
        });
        rig.root.updateMatrixWorld(true);
        if (!label.startsWith('npc') && !label.startsWith('warmup')) {
          const chains = [rig.leftArm, rig.rightArm, rig.leftElbow, rig.rightElbow, rig.leftLeg, rig.rightLeg, rig.leftKnee, rig.rightKnee];
          if (chains.some((joint) => joint.children.length === 0)) failures.push({ label, articulation: 'empty joint chain' });
        }
        let finite = true;
        rig.root.traverse((node) => { if (!node.matrixWorld.elements.every(Number.isFinite)) finite = false; });
        const socket = rig.getTrailOrigin(new THREE.Vector3());
        const hipError = Math.abs(rig.hips.position.y - rig.hips.userData.baseY);
        if (!finite || !Number.isFinite(socket.lengthSq()) || hipError > 0.03 || rig.outlines.length === 0) {
          failures.push({ label, demon, finite, hipError });
        }
        rig.setOutlines(false);
        if (rig.outlines.some((outline) => outline.visible)) failures.push({ label, outlines: 'disable failed' });
        rig.setOutlines(true);
        game.renderer.render(scene, camera);
      }
      if (!label.startsWith('npc') && !label.startsWith('warmup')) {
        routeDiversity.push({ label, poses: routeSignatures.size });
        if (routeSignatures.size !== 8) failures.push({ label, routeDiversity: routeSignatures.size });
      }
      rig.root.position.y = 0;
      rig.dispose();
      scene.remove(rig.root);
    };

    // Warm shader variants and app-lifetime NPC palette caches before leak checks.
    exercise(createCharacterRig(CHARACTERS.charlie), 'warmup');
    const npcKinds = ['sinner', 'cannibal', 'drone', 'imp', 'enforcer', 'exorcist'];
    npcKinds.forEach((kind) => exercise(createNPCRig(kind, '#8c294d', '#55dce8'), `warmup-${kind}`));
    game.renderer.renderLists.dispose();
    const before = { ...game.renderer.info.memory };

    for (const definition of Object.values(CHARACTERS)) exercise(createCharacterRig(definition), definition.id);
    const options = {
      archetype: ['demonic', 'animalistic', 'avian', 'tv', 'arachnid', 'skeletal'],
      horns: ['none', 'curved', 'antlers', 'spikes'],
      wings: ['none', 'bat', 'feathered', 'moth'],
      tail: ['none', 'spade', 'serpent'],
      suit: ['modern', 'victorian', 'showman'],
      face: ['grin', 'fangs', 'skull'],
    };
    const covered = Object.fromEntries(Object.keys(options).map((key) => [key, new Set()]));
    let customCount = 0;
    for (let a = 0; a < options.archetype.length; a += 1) {
      for (let variant = 0; variant < 4; variant += 1) {
        const i = a * 4 + variant;
        const custom = {
          name: `Verification ${i}`, archetype: options.archetype[a],
          primary: '#8e2854', secondary: '#3fb6bd', skin: '#ddd0c5', hair: '#efe0c0', glow: '#ff6f9f',
          horns: options.horns[variant], wings: options.wings[(a + variant) % 4],
          tail: options.tail[i % 3], suit: options.suit[i % 3], face: options.face[(a + variant) % 3],
        };
        Object.keys(options).forEach((key) => covered[key].add(custom[key]));
        exercise(createCharacterRig(getCharacter('custom', custom), custom), `custom-${i}`);
        customCount += 1;
      }
    }
    npcKinds.forEach((kind) => exercise(createNPCRig(kind, '#8c294d', '#55dce8'), `npc-${kind}`));
    game.renderer.renderLists.dispose();
    const after = { ...game.renderer.info.memory };

    game.startGame('charlie');
    while (game.dialogueActive) game.closeDialogue();
    game.player.position.set(3, 0, -4);
    game.player.rig.root.rotation.y = 1.1;
    game.player.demon = true;
    game.player.rig.setDemon(true);
    const ids = [...Object.keys(CHARACTERS), 'custom'];
    let switches = 0;
    let companionSwaps = 0;
    let liveBefore = null;
    let liveAfter = null;
    for (let cycle = 0; cycle < 3; cycle += 1) {
      for (const id of ids) {
        const custom = game.store.data.custom;
        const previousCompanions = [...game.player.companions.group.children];
        const definition = getCharacter(id, custom);
        game.player.setCharacter(definition, id === 'custom' ? custom : undefined);
        const expectedCompanions = definition.companion?.count ?? 0;
        if (game.player.companionDebug.length !== expectedCompanions || game.player.companions.group.children.length !== expectedCompanions || previousCompanions.some((root) => root.parent !== null)) {
          failures.push({ companionSwap: id, expectedCompanions, actual: game.player.companionDebug.length });
        }
        if (expectedCompanions > 0) companionSwaps += 1;
        game.player.animatePreview(cycle + switches * 0.07, 1 / 60);
        game.renderer.render(game.scene, game.camera);
        game.renderer.renderLists.dispose();
        if (cycle === 0 && id === 'custom') liveBefore = { ...game.renderer.info.memory };
        if (cycle === 2 && id === 'custom') liveAfter = { ...game.renderer.info.memory };
        const preserved = game.player.position.x === 3 && game.player.position.z === -4
          && game.player.rig.root.rotation.y === 1.1 && game.player.rig.demonGroup.visible
          && game.player.defenseVisual.parent === game.player.rig.root;
        if (!preserved) failures.push({ switch: id, cycle });
        switches += 1;
      }
    }

    const streamed = new Set();
    const towerShaders = [];
    for (const id of ['hotel', 'downtown', 'cannibal', 'vee', 'carmine', 'border']) {
      game.fastTravel(id);
      while (game.dialogueActive) game.closeDialogue();
      game.npcs.npcs.filter((npc) => npc.district === id && npc.root.visible).forEach((npc) => {
        streamed.add(npc.archetype);
        npc.root.updateMatrixWorld(true);
        if (!npc.root.matrixWorld.elements.every(Number.isFinite) || npc.rig.outlines.length === 0) failures.push({ streamed: npc.id });
      });
      const tower = game.world.towers.get(id);
      if (tower && !tower.district.event) {
        tower.update(1.25);
        const uniforms = tower.shield.material.uniforms;
        towerShaders.push(Boolean(uniforms?.uColor && uniforms?.uPulse && uniforms?.uTime?.value === 1.25));
      }
    }
    return {
      failures, canon: Object.keys(CHARACTERS).length, customCount, npcKinds, switches, companionSwaps, liveBefore, liveAfter,
      covered: Object.fromEntries(Object.entries(covered).map(([key, values]) => [key, [...values].sort()])),
      overlayRigs, maxBaseMeshes: Math.max(...maxBaseMeshes), maxVisibleBaseMeshes: Math.max(...visibleBaseMeshes), maxOutlines: Math.max(...outlineCounts), memory: { before, after },
      streamed: [...streamed].sort(), towerShaders, routeDiversity,
    };
  });

  const expectedOptions = {
    archetype: ['animalistic', 'arachnid', 'avian', 'demonic', 'skeletal', 'tv'],
    face: ['fangs', 'grin', 'skull'], horns: ['antlers', 'curved', 'none', 'spikes'],
    suit: ['modern', 'showman', 'victorian'], tail: ['none', 'serpent', 'spade'],
    wings: ['bat', 'feathered', 'moth', 'none'],
  };
  assert.equal(result.canon, 13);
  assert.equal(result.customCount, 24);
  assert.deepEqual(result.covered, expectedOptions);
  assert.deepEqual(result.npcKinds, ['sinner', 'cannibal', 'drone', 'imp', 'enforcer', 'exorcist']);
  assert.ok(result.overlayRigs.length >= 7 && result.maxVisibleBaseMeshes <= 56 && result.maxOutlines <= 36, `overlay/batch regression: ${JSON.stringify(result)}`);
  assert.deepEqual(result.memory.after, result.memory.before);
  assert.equal(result.switches, 42);
  assert.equal(result.companionSwaps, 9);
  assert.deepEqual(result.liveAfter, result.liveBefore);
  assert.ok(['cannibal', 'drone', 'enforcer', 'imp', 'sinner'].every((kind) => result.streamed.includes(kind)));
  assert.ok(result.towerShaders.length === 4 && result.towerShaders.every(Boolean));
  assert.deepEqual(result.failures, []);
  assert.deepEqual(issues, []);
  console.log(JSON.stringify({ result, issues, passed: 13 }, null, 2));
} finally {
  await browser?.close();
}
