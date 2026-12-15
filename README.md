# HAZBIN // ASCENSION

**Ascension to Overlord** — a non-commercial, free-to-play *Hazbin Hotel* fan-game vertical slice. This repository contains a playable TypeScript + Three.js/WebGL2 + React reference runtime, all thirteen canon move kits, a modular Sinner/Overlord creator, six connected Pride Ring districts, complete turf/Extermination progression, original procedural stand-in art and synthesized audio, and engine-port/asset-pipeline documentation.

> **Fan-project notice:** *Hazbin Hotel* and its characters belong to Vivienne Medrano / SpindleHorse. This is an unofficial, non-commercial fan project and is not affiliated with or endorsed by SpindleHorse, A24, or Amazon. Do not sell builds, characters, soul contracts, upgrades, or currency. No ripped show models, textures, voices, or music are included. Confirm permission before distributing any third-party or canonical art assets.

---

## Run it

Requirements: **Node.js 22.12+** (Node 22 LTS recommended), npm, and a WebGL2-capable browser.

```bash
npm ci
npm run dev
# Open the printed URL (default: http://localhost:5173)

npm run typecheck   # strict TypeScript project check
npm run build       # production bundle in dist/
npm run preview     # serve dist/ on 0.0.0.0
npm run verify      # typecheck + 118 deterministic Chromium/WebGL2 assertions
```

`npm run verify` starts an isolated Vite server on port 5173 when one is not already running, executes progression, mechanics/UI, combat-expansion, generated-GLB rig, and visual-rig polish suites, then cleans up its processes. It uses `@sparticuz/chromium` by default; set `CHROMIUM_PATH=/path/to/chrome` to use another Chromium, or `HAZBIN_TEST_URL=http://host:port/` to test an existing deployment. Minimal Linux containers without Chromium’s system libraries can decompress the package’s `bin/al2023.tar.br` bundle with Brotli, extract it under `/tmp/al2023`, and prefix the command with `LD_LIBRARY_PATH=/tmp/al2023/lib`. Individual suites are available as `verify:progression`, `verify:mechanics`, `verify:expansion`, `verify:rig`, and `verify:polish` while `npm run dev` is running.

There are no API keys, accounts, paid assets, backend services, or install-time asset downloads. Progress saves locally under `hazbin-ascension-save-v1`; private browsing falls back to an in-memory save.

**First five minutes:** Enter the Pride Ring → walk up the red carpet → press **F** beside Vaggie → complete the Hotel briefing → press **Tab** → select **Downtown** → take the free 666 Taxi. Clear the relay guards, destroy the unshielded relay, defeat its lieutenant, and press **F** at the gold beacon to sign the district.

---

## Controls

| Input | Action |
|---|---|
| **WASD / Arrow keys** | Camera-relative movement |
| **Mouse** | Orbit camera after clicking the viewport; wheel zooms |
| **Right-drag** | Fallback camera orbit when pointer lock is unavailable |
| **Shift** | Character-specific traversal / sprint; hold in air to glide on capable kits |
| **Space** | Jump; Lucifer, Carmilla, and feathered custom characters have an extra air jump; hold to glide where available |
| **J / Left click** | Buffered five-hit light route; hit 4 launches and hit 5 is a kit-specific showstopper |
| **K / Right click** | Heavy launcher; after hit 2–4, **K → J** branches and resumes the next light beat (RMB also starts a camera drag) |
| **E** | Signature ranged / area skill |
| **Q** | Block, counter, reflect barrier, shadow-step, or glitch dash |
| **R** | Full Demon ultimate at 100% charge |
| **F** | Talk / sign soul contract / start Extermination event |
| **Tab** | District map, soul contracts, upgrades, free taxi |
| **Esc** | Pause / back |
| **M** | Master mute |

Coarse-pointer/touch devices receive an analog joystick and labeled action buttons. Touch and keyboard interaction share the same interaction queue.

---

## What is playable

### The loop: Ascension to Overlord

1. **Hotel safe hub:** Vaggie’s story briefing, Husk’s healing drink, contract board, rapid sanctuary regeneration, roster and creator previews.
2. **Turf war:** defeat shield-linked relay guards → break the propaganda relay → defeat the named rival lieutenant → sign the block’s soul contract.
3. **Build an Overlord:** claimed turf grants Power, souls, a permanent passive buff, and story unlocks. Spend souls on three ranks each of Vitality, Ferocity, and Flow.
4. **Reactive streets:** sinners film combat, cower, flee, taunt, charm/react to statuses, and ambush; guards coordinate around relays and exorcists arrive in escalating waves.
5. **Extermination finale:** survive six waves / 60 seconds inside the Border’s 100 m event radius. Leaving or dying fails the attempt; it can be retried freely and replayed for souls.
6. **Free roster:** every canon fighter is earned in play. There is no real-money currency, gacha, premium unlock path, or paywall.

### Districts and permanent rewards

Coordinates use **1 Three.js unit = 1 metre**, Y-up, and district centers in `(X, Z)`.

| District | Center | Contract / event | Power + souls | Permanent buff | Unlock |
|---|---:|---|---:|---|---|
| Hazbin Hotel | `(0, 0)` | Vaggie’s prologue briefing | `0 + 50` | Sanctuary: rapid healing in the plaza | Vaggie |
| Downtown | `(0, -200)` | 666 Propaganda Relay → Marty “The Margin” Maw | `120 + 180` | +20% souls from defeated enemies | Alastor |
| Cannibal Town | `(215, -40)` | Old Town Dinner Bell → Martha Mayhem | `140 + 210` | 5% direct-hit lifesteal | Rosie |
| Vee Tower | `(-215, -40)` | VoxTek Uplink Spire → Chad, VP of Synergy | `170 + 250` | Signature cooldowns recover 15% faster | Vox |
| Weapons Sector | `(0, 220)` | Carmine Foundry Control → Briggs, Steel Broker | `160 + 240` | +15% outgoing damage | Sir Pentious + Carmilla |
| Extermination Border | `(255, 210)` | Survive 60 s / six exorcist waves | `250 + 360` | +20% ultimate gain | Lucifer |

All roads are traversable without a loading screen. The taxi is a complimentary convenience, not a progression gate.

### All free character unlocks

| Character | Gameplay requirement | Combat identity |
|---|---|---|
| Charlie Morningstar | Initial roster | Trident/firework all-rounder; Razzle & Dazzle shield/parry; Demon Princess support aura |
| Custom Sinner / Overlord | Initial creator | Six archetypes with modular anatomy, tailoring, palette, signature, and Full Demon layer |
| Vaggie | Complete Hotel briefing | Precise angelic-spear riposte and Exorcist’s Answer |
| Alastor | Claim Downtown | Cane/tendril space control; three persistent Little Shadows; static-step; Radio Wendigo |
| Rosie | Claim Cannibal Town | Parasol/charm potluck control; polite draining counter and cannibal swarm |
| Vox | Claim Vee Tower | Cable/hypnosis control; persistent Shok.wav companion; glitch dash; media blackout |
| Sir Pentious | Claim Weapons Sector | Frank + two Egg Boiz formation AI, artillery volleys, Death Ray Mark IX |
| Carmilla Carmine | Claim Weapons Sector | Angelic-steel ballet, anti-exorcist bonus, extra air jump, ribbon dance and poise counter |
| Zestial | Reach 600 Overlord Power | Four-armed elder-spider fear control, emerald conjuration, cloak barrier and spectral finishers |
| Lucifer | Survive the Border | Golden fire/constructs, aerial mobility, six-wing reflector, Seraphim meteor dives |
| Valentino | Defeat 8 Vee-district hostiles | Acid/pistol zoning, chaining smoke and poison |
| Velvette | Reach 300 Overlord Power | Fast viral-mark rushdown and runway traversal |
| Angel Dust | Achieve an 8-hit combo | Multi-arm web/tommy-gun bullet ballet |
| Husk | Claim your first turf district | Card/gambler mid-range kit, critical-hit Royal Flush |

The complete move data—damage, cooldowns, colors, durations, descriptions, passives, and traversal speeds—is in [`src/game/data/characters.ts`](src/game/data/characters.ts).

### Upgrades

| Contract upgrade | Effect per rank | Rank costs (souls) |
|---|---|---|
| Borrowed Vitality | +25 maximum health | 90 / 170 / 280 |
| Sharpened Clause | +10% outgoing damage | 110 / 200 / 320 |
| Broadcast Eternity | −8% signature cooldown | 100 / 190 / 300 |

Multipliers stack with district passives and Full Demon modifiers through `CombatModifiers`.

---

## Exact repository structure

```text
hazbin-hotel-game/
├── index.html                       # Web entry + metadata
├── package.json                     # Vite/TypeScript/React/Three scripts and dependencies
├── tsconfig.json                    # Strict ES2022 project config
├── vite.config.ts                   # 0.0.0.0 dev/preview host and ES2022 build
├── public/
│   ├── favicon.svg                  # Original pentagram favicon
│   └── models/
│       ├── README.md                # Drop-zone and legal/scale rules
│       └── manifest.example.json    # Example external-rig manifest
├── docs/
│   ├── RENDERING.md                 # Exact GLSL math, post chain, Unity/UE5 material nodes
│   ├── ASSET_PIPELINE.md            # Blender → GLB/FBX → playable rig + modular props
│   ├── UNITY_UE5_PORTING.md         # Component hierarchies, Blueprint/state graphs, settings
│   └── LEVELS_AND_COMBAT.md         # World layout, encounter tables, frame/action contracts
├── scripts/verify/                  # Reproducible Chromium progression, combat, UI, GLB, and rig tests
└── src/
    ├── main.tsx                     # React root + self-hosted Latin font subsets
    ├── App.tsx                      # Game lifecycle and React ↔ simulation event bridge
    ├── styles.css                   # Channel 666 cut-corner UI, HUD, responsive/touch themes
    ├── vite-env.d.ts                # Vite ImportMeta types
    ├── components/
    │   ├── TitleScreen.tsx          # Broadcast title / news / progress card
    │   ├── RosterScreen.tsx         # All canon/custom kits + live 3D preview
    │   ├── CreatorScreen.tsx        # Modular anatomy, suit, face, palette, archetype
    │   ├── HUD.tsx                  # Vitals, cooldowns, style, waypoint, minimap, barks
    │   ├── MapScreen.tsx            # SVG city map, district details, contracts, upgrades, taxi
    │   ├── PauseScreen.tsx          # Settings, controls, return/reset flow
    │   ├── Overlays.tsx             # Dialogue, toasts, death, interaction, touch controls
    │   └── CharacterPortrait.tsx    # Lightweight original SVG portraits
    └── game/
        ├── Game.ts                  # Fixed-step orchestrator, progression, events, snapshots
        ├── types.ts                 # Shared character/district/save/VFX contracts
        ├── assets/
        │   └── RigAssetAdapter.ts   # Lazy GLB/FBX loader, skinned cel rig, clips, sockets, skins
        ├── core/
        │   ├── InputManager.ts      # Keyboard/mouse/pointer-lock/touch action bridge
        │   ├── CameraRig.ts         # Play/preview plus dialogue and ultimate cinematic shots
        │   └── AudioManager.ts      # 124 BPM synthesized cabaret score + procedural SFX buses
        ├── data/
        │   ├── characters.ts        # 13 canon kits + companion specs + 6 custom archetypes
        │   ├── combos.ts            # Named five-beat routes, showstoppers and branch copy
        │   ├── districts.ts         # Six district definitions and spatial lookup
        │   └── dialogue.ts          # Briefings, intros, clears, character barks
        ├── entities/
        │   ├── CharacterFactory.ts  # Rig contract, procedural assembly + external-resolver seam
        │   ├── CharacterGeometry.ts # Sculpted anatomy, faces, hair and costume forms
        │   ├── CharacterDetails.ts  # Canon silhouettes, weapons, wings, hats and accessories
        │   ├── CharacterFaces.ts    # Sculpted/packed normal + demon faces, Express/Blink morphs
        │   ├── CharacterAnimation.ts# Five-hit, branch, skill and locomotion choreography
        │   ├── CompanionSystem.ts   # Shok.wav, Little Shadows, Frank & Egg Boiz AI and assists
        │   ├── Player.ts            # Five-hit/branch combat, kits, companions, traversal, demon
        │   └── NPC.ts               # Civilians, guards, ambushers, lieutenants, exorcists
        ├── rendering/
        │   ├── CelMaterial.ts       # Satin/SSS/CRT surface shader + fine skinned/morphed ink
        │   ├── StageMaterial.ts     # Rough architectural satin PBR wrapper
        │   ├── StageLighting.ts     # District/character three-point rig + portrait stage
        │   ├── VolumetricMaterial.ts# Edge-faded additive theatrical/god-ray cones
        │   └── PostFX.ts            # HDR depth DOF, bloom, grade, output, MSAA/FXAA
        ├── systems/
        │   ├── ProgressionStore.ts  # Versioned save, free unlocks, upgrades, settings
        │   └── VFXSystem.ts         # Pooled particles/trails/rings/beams/decals/projectiles/numbers
        └── world/
            ├── World.ts             # Streamed district chunks, roads, Hotel, sky/moon/ash, collision
            ├── WorldDressing.ts     # Instanced streets, Hotel dressing, leaded glass, props
            └── SignalTower.ts       # Guard-linked shields, relay destruction, claim beacon
```

---

## Architecture and runtime contracts

### Simulation and presentation

- **Fixed gameplay step:** `1 / 60 s`; frame delta is clamped to 50 ms and at most five fixed steps run per rendered frame to avoid spiral-of-death stalls.
- **Render/simulation separation:** React receives throttled HUD snapshots every **75 ms**, not every frame. Three.js owns the world; React never reconciles scene meshes.
- **Hit-stop:** combat hit-stop pauses gameplay accumulation while camera, world animation, VFX at 8% speed, shaders, and post FX continue. Typical light/heavy/launcher hit-stop is **42 / 75 / 85 ms**; relay destruction uses **140 ms**.
- **Responsiveness:** **190 ms** action buffer, **120 ms** coyote time, post-hit cancels 45 ms after contact, soft facing assistance, input-triggered squash/stretch, procedural pose smoothing, and 45/90 ms imported-clip cross-fades.
- **Event flow:** `InputManager → Game.fixedUpdate → Player/NPC/World/VFX → callbacks → App → screens`. Story dialogue freezes combat without losing the current scene.
- **State preservation:** opening the roster/creator from pause or the map stores player position/yaw and restores it on return. A fresh menu deploy clears stale skill/defense cooldowns.

### Streaming, LOD, collision, and budgets

- District chunk visibility: **285 m**, always including the active district.
- High-detail props/windows/road dressing: **155 m**.
- Signal tower visibility: **310 m**.
- Static collision spatial hash: **36 m cells**; player radius **0.55 m**.
- NPCs instantiate per district on first activation, update only the active district, use cheap crowd separation and telegraphed attacks, and disappear/reconcile correctly after turf is claimed.
- Procedural rigs merge same-pivot opaque pieces by material and ink thickness while preserving articulated pivots, sway groups, floating demon props, sockets, and consolidated morphing faces. Shared material caches avoid duplicate shader instances. Across all 13 canon rigs and 24 creator combinations, the expanded polish audit measured at most **54 visible base meshes** and **34 ink hulls** per rig (budgets: 56 / 36).
- Impact particles are pooled; transient meshes, trails, and damage labels are capped and cleaned up. Projectiles have a hard **64-instance cap** and dispose unique GPU resources on expiry or clear.
- **Cinema:** device pixel ratio cap **1.4**, half-float HDR with depth textures, 4× MSAA, scene-depth close-up DOF, two tracked gameplay spots (three for shots/preview), restrained bloom, ACES output; no FXAA.
- **Performance:** DPR cap **1.0**, 0× MSAA + FXAA when post is enabled, no DOF or tracked real-time spots during gameplay, and no theatrical beam cones. Performance + Bloom Off bypasses `EffectComposer` and renders directly to the canvas.
- Headless SwiftShader is not representative of hardware frame rate. Current 960×600 performance-mode taxi-view captures rendered solo Charlie at **97.3k triangles / 497 scene calls** (Hotel) and **97.7k / 408** (Vee); Alastor with three active Little Shadows measured **108.3k / 555** and **108.7k / 471**. The increase from the pre-cinematic 54.7k archive is primarily dimensional hero faces, beveled tailoring, and smoother hair/horn geometry—not draw-call proliferation (+11–14 calls for solo Charlie). Profile on target GPUs before setting final console/mobile budgets.

### Save schema

`ProgressionStore` loads and sanitizes version `1`, preserving settings across a full reset. Stored fields are:

```ts
{
  version: 1,
  selected, unlocked, souls, power, claimed,
  briefingComplete, exterminationSurvived,
  killsByDistrict, bestCombo,
  upgrades: { vitality, ferocity, flow },
  custom,
  settings: { audio, music, bloom, outlines, shake, quality, sensitivity }
}
```

Claimed districts reconcile tower and guard state on startup; claimed districts stop hostile guard aggro and display gold beacons. Loading or claiming also reconciles every earned briefing, district, contract, Power, combo and Vee-kill unlock, so older v1 saves immediately receive Carmilla and Zestial when their milestones are already met.

---

## Rendering and asset replacement

The hybrid look is deliberate: **crimson, foggy, emissive theatrical environments** behind **smooth cinematic-toon characters** with satin roughness, warm subsurface skin/hair edges, normalized painted gradients, camera-relative colored rims, and optional fine resolution-stable contour ink. District and character looks drive a shared three-point stage rig; dialogue and ultimate wind-ups use collision-aware front three-quarter cameras and smoothed depth-based focus pulls.

The character/animation expansion retains articulated elbows and knees, character-specific five-hit/branch silhouettes, wrist-stabilized weapons, persistent companion formations, and bespoke Carmilla/Zestial anatomy and demon layers. The cinematic presentation pass replaces alpha facial cards with extruded/spherically warped geometry, packed per-vertex albedo/surface/emission attributes, independent `Express`/`Blink` morphs, and separate Full Demon eye overlays. Beveled costume panels, semantic skin/hair/fabric/metal/eye/teeth/screen response, Vox CRT glass, Alastor’s radio eyes/runes/microphone/rear locks, exorcist masks, halos, and metallic trim preserve each silhouette at close range. Fabric maps, tapered hair/horns, soft contact shadows, secondary motion, and same-pivot static mesh batching remain intact.

Architectural `StageMaterial` surfaces, leaded Hotel glass, and zero-edge-alpha volumetric cones add dimensional haze without veiling the cast. Streets retain seeded asphalt, wet neon reflections, crosswalks, posters, steam, and district props; relay shields keep their animated Fresnel/grid shader. Cinema bloom is **0.44 strength / 0.38 radius / 1.12 threshold** (Performance **0.28 / 0.30 / 1.20**), so neon and eye/LED emission glow without erasing facial or facade detail.

- Exact satin/SSS/CRT, outline, stage-light, volumetric, sky, moon, DOF, bloom, grade, and color-space equations: **[docs/RENDERING.md](docs/RENDERING.md)**.
- Step-by-step Blender/DCC export, socket naming, clip contract, GLB/FBX registration, eyes/teeth masking, modular skins, validation, and troubleshooting: **[docs/ASSET_PIPELINE.md](docs/ASSET_PIPELINE.md)**.
- Exact Unity URP and Unreal Engine 5 component hierarchies, input/state/Blueprint graphs, movement values, material/post nodes, World Partition/WP equivalents: **[docs/UNITY_UE5_PORTING.md](docs/UNITY_UE5_PORTING.md)**.
- Blockout dimensions, roads, encounter placement, combat timings, AI state machines, and acceptance checklist: **[docs/LEVELS_AND_COMBAT.md](docs/LEVELS_AND_COMBAT.md)**.

The shipped procedural rigs make the game immediately runnable. To use authored characters, preload them and install the existing resolver before constructing `Game`:

```ts
import { RigAssetLibrary } from './game/assets/RigAssetAdapter';
import { setCharacterRigResolver } from './game/entities/CharacterFactory';

const rigs = new RigAssetLibrary();
await rigs.preload({ alastor: '/models/alastor/alastor.glb' });
setCharacterRigResolver((definition) =>
  definition.id === 'alastor'
    ? rigs.instantiate('alastor', ALASTOR_MANIFEST)
    : null, // null keeps the procedural fallback
);
```

GLTF/FBX loaders are dynamically imported only when this path is used. Imported rigs support GPU skinning, morph normals/positions, mapped albedo/emissive textures, ink masks, shared-skeleton modular clothing, rigid socket props, Full Demon subtrees/morphs, and all existing combat callbacks.

---

## Verification status

Validated in this workspace:

- `npm run typecheck` — passes with strict unused/type checks.
- `npm run build` — production Vite bundle succeeds.
- Headless Chromium/WebGL2 — title, roster, creator, Hotel HUD, combat, map, and shader compilation checked without page/shader errors.
- `npm run verify` — **118 checks total**, with zero page/console/shader errors:
  - **45 progression assertions:** briefing, all four relay chains, six-wave Border survival, all thirteen free canon unlocks (including Carmilla and Zestial), legacy-save milestone reconciliation, all 13 Full Demon forms, upgrades, persistence, pause-roster restoration, death, and Hotel respawn.
  - **15 mechanics/UI checks:** custom-contract Power, projectile cap/cleanup, Rosie’s early perfect counter, Velvette hit-stop, Angel’s once-per-string follow-up, NPC outlines, creator CTA/deployment, keyboard mute, active-speaker cinematic focus, queued-dialogue line reset, and companion HUD state.
  - **31 combat-expansion assertions:** named five-beat data, real buffered input/contact frames and exact damage, all three active/recovery heavy branches and J-resume points, Carmilla/Zestial kits and passives, autonomous companion damage/AI states, synchronized fifth-hit recalls, outline propagation/disposal, companion HUD, and all 14 roster cards.
  - **14 generated-rig checks:** skinned/morphed GLB + rigid socket prop, all 16 required semantic clips, satin/ink conversion, Full Demon morph, zero-based runtime to one-based DCC clip mapping, `Light5`/`Branch1–3` scrubbing, genuine legacy-GLB fallbacks, replay reset, and exact trail sockets in idle and combat poses.
  - **13 visual-rig/polish checks:** all 13 canon rigs in normal/Full Demon poses, eight distinct route/branch signatures per playable rig, articulated elbow/knee chains, 24 creator combinations, six NPC archetypes, named independent `Express`/`Blink` morphs, mesh/ink budgets, exact standalone and live GPU memory stability across 42 swaps (nine with companions), streamed districts, and four relay shield shaders.
- Additional cinematic browser audits: eight staged facial close-ups, all 14 normal/Full Demon roster sheets, actual React roster-card + companion synchronization, independent finite `Express`/`Blink` morphs on every normal/demon face, active depth-texture DOF in dialogue and ultimate shots, 0/2 performance/cinema gameplay spot budgets, and clean world/post teardown.
