# Rigged Character & Modular Prop Integration

This pipeline replaces procedural stand-ins without rewriting combat. The playable code continues to call `CharacterRig.animate`, `setDemon`, `setFlash`, `setOutlines`, and `getTrailOrigin`; `ExternalCharacterRig` fulfills that contract with a GLB or FBX.

**Runtime files:** `src/game/assets/RigAssetAdapter.ts`, `src/game/entities/CharacterFactory.ts`, `src/game/rendering/CelMaterial.ts`.

---

## 1. Naming and folder contract

Use this layout under `public/` so Vite copies it unchanged and production URLs remain relative to the site root:

```text
public/models/
├── manifest.example.json
├── shared/
│   ├── sinner_base.glb               # Shared humanoid armature + base body
│   ├── clips_locomotion.glb          # Optional clip-only library for native tools
│   └── tex/
│       ├── ink_mask_face.png         # Linear R mask; white ink / black no ink
│       └── noise.png
├── alastor/
│   ├── alastor.glb                   # Skinned mesh, armature, sockets, clips
│   ├── alastor_demon.glb             # Optional demon-only rigid/skinned layer
│   └── manifest.json
├── custom/
│   ├── base_sinner.glb
│   ├── horns_curved.glb
│   ├── horns_antlers.glb
│   ├── wings_bat.glb
│   ├── wings_seraph.glb
│   ├── tail_spade.glb
│   ├── suit_victorian.glb            # Skinned to shared base armature
│   └── face_sharp.glb
└── props/
    ├── hotel_neon.glb
    ├── relay_console.glb
    └── carmine_crate.glb
```

Rules:

1. **Never commit assets you do not have permission to distribute.** Keep proprietary source `.blend`/`.fbx` files in external art storage; commit only cleared, optimized exports.
2. Use lowercase file names and stable semantic IDs (`alastor`, `horns_curved`), not display names.
3. Give every material a unique stable name (`Alastor_Suit`, `Alastor_Face`); the manifest keys on these names.
4. One character GLB has one armature. Do not export duplicate armatures for weapons, hats, or eyes.

---

## 2. DCC / Blender preparation (exact steps)

These steps use Blender 4.x; equivalent Maya settings are listed where consequential.

### Scene, scale, orientation

1. Set **Scene Properties → Units → Metric**, Unit Scale **1.0**, Length **Metres**.
2. Author the character along Blender **−Y forward**, **+Z up**. Blender’s glTF `+Y Up` export converts this to runtime **+Z forward**, **+Y up**.
3. Put soles at `Z = 0` and center the pelvis over `(X=0, Y=0)`. The adapter also recenters and ground-aligns bounds, but clean source pivots make sockets predictable.
4. Target base heights: Charlie/custom **3.15 m**, Alastor/Angel/Valentino/Vox/Pentious **3.35–3.55 m**, Carmilla **3.40 m**, Zestial **4.20 m**, Velvette **2.85 m**, lieutenants **3.6 m**. Runtime `manifest.height` performs final uniform normalization, including centimetre-scaled FBX roots.
5. Select meshes and armature → **Object → Apply → Rotation & Scale**. After applying armature scale, play every action to confirm location curves were not distorted. The runtime wrapper handles residual FBX unit scale safely, but clean 1.0 source scale is preferred for native ports.
6. Do not bake Full Demon’s gameplay scale into the mesh. `Player` scales the root to **1.30×** for Alastor and **1.10×** for other characters; additional demon growth belongs on named bones or a morph.

### Armature and weights

Recommended base hierarchy (exact names may be mapped in `manifest.sockets`):

```text
Root
└── Hips
    ├── Spine_01
    │   └── Spine_02
    │       ├── Neck → Head
    │       ├── Clavicle_L → UpperArm_L → LowerArm_L → Hand_L
    │       ├── Clavicle_R → UpperArm_R → LowerArm_R → Hand_R
    │       └── Wing_L / Wing_R / ExtraArm_* (kit-specific)
    ├── UpperLeg_L → LowerLeg_L → Foot_L → Toe_L
    └── UpperLeg_R → LowerLeg_R → Foot_R → Toe_R
```

- **Four skin influences maximum per vertex.** Normalize weights (`Weight Paint → Weights → Normalize All`, limit 4).
- Delete unused vertex groups; keep every shared-skeleton bone even if the current outfit does not weight to it.
- Avoid nonuniform bone scale in bind pose. Use bone scale only for deliberate squash/stretch animation.
- Recommended hero budget: **≤90 deform bones**, **35–60k triangles LOD0**, **≤4 surface materials**, 2K albedo + 2K emissive + 1K/2K mask. NPCs: **≤45 bones**, **8–18k triangles**, 1K textures.
- Keep eyes, pupils, teeth, TV screens, and alpha-cutout grin cards as separate mesh/material islands so they can omit ink hulls cleanly.

### Sockets / locators

Create empties (Blender) or locators (Maya), parent them to the relevant bone with **Keep Transform**, and use these names:

| Socket | Parent | Local convention | Purpose |
|---|---|---|---|
| `SOCKET_Weapon` | `Hand_R` | Origin at grip; +Y along shaft/blade; +Z forward | Weapon mount and fallback trail emitter |
| `SOCKET_Trail` | Weapon bone or `SOCKET_Weapon` | Origin at blade/cane tip | Exact VFX trail origin; optional |
| `SOCKET_Head` | `Head` | Origin between eyes; +Z forward | Hats, horns, hair, face modules |
| `SOCKET_Back` | `Spine_02` | Origin between shoulder blades; −Z outward | Wings, parasol holster, coat tails |
| `SOCKET_LeftHand` | `Hand_L` | Match `SOCKET_Weapon` | Secondary gun/cards/shield |
| `SOCKET_ExtraArm0…3` | Extra arm hand bones | Match hand socket | Angel/custom arachnid modules |
| `SOCKET_Root` | `Root` | Feet origin | Full-body aura/Full Demon layer |

The adapter also reads glTF custom property `hazbinSocket: "canonicalName"`. Explicit `SOCKET_*` names are easier to inspect.

### Eyes/teeth outline masks

**Preferred:** select the eye/tooth/screen object → **Object Properties → Custom Properties → Add**:

```text
hazbinNoInk = true   (Bool)
```

Enable **Custom Properties / Extras** during glTF export. You can also set `hazbinNoInk` on a material. For UV-level masking, paint white where ink is allowed and black over facial islands; mark that texture **Non-Color / Linear** and pass it as `inkMask` in a TypeScript manifest.

### Animation clips and exact contact poses

Use **in-place** clips. The capsule/controller supplies world translation and rotation; remove root-motion translation tracks. Keep subtle hip bob, finger poses, facial shape keys, and weapon-bone movement.

Create/stash NLA tracks with these exact names (or map custom names in the manifest):

```text
Idle, Run, Sprint, Jump, Fall, DemonIdle,
Light1, Light2, Light3, Light4, Light5, Branch1, Branch2, Branch3,
Heavy, Skill, Defense,
Ultimate, Hurt, Dead
```

`RigAssetAdapter` **scrubs one-shot clips to `state.progress`**, the simulation’s normalized action time. Clip length therefore does not change hit timing. Pose the contact frame at these normalized times:

| Clip | Runtime duration | Contact / important normalized pose |
|---|---:|---:|
| Light1 | 0.29 s | **38%** (`0.110 s`) |
| Light2 | 0.30 s | **38%** (`0.114 s`) |
| Light3 | 0.34 s | **38%** (`0.129 s`) |
| Light4 launcher | 0.47 s | **46%** (`0.216 s`) |
| Light5 showstopper | 0.58 s | **46%** (`0.267 s`) |
| Branch1 / Branch2 / Branch3 | 0.56 s (Demon ÷1.28) | **40%** (`0.224 s` normal); distinct intercept / rising / committed poses |
| Heavy launcher | 0.64 s (Demon ÷1.28) | **44%** (`0.282 s`) |
| Skill | 0.72 s | **37.5%** (`0.270 s`; simulation clock `hitTime = 0.27 s`) |
| Ultimate transformation | 1.00 s | **32%** (`0.320 s`) |
| Defense — teleport/glitch | 0.36 s | Clear silhouette by **20%**, evasive through action |
| Defense — Rosie counter | 0.68 s | Parry pose within **0.34 s** |
| Defense — Lucifer barrier | 0.90 s | Reflect pose by **0.10 s**, held through 0.55 s window |
| Defense — Charlie shield | 1.15 s | Shield closed by **0.10 s**, perfect window 0.28 s |
| Hurt | 0.34 s (Demon 0.18 s) | Maximum recoil around **35%** |
| Dead | Player holds until respawn choice | Final pose at **100%**, clamped |

At 30 fps, round Light clips to **9 / 9 / 10 / 14 / 17 frames**, Branch clips to **17 frames**, Heavy to **19 frames**, Skill to **22 frames**, Ultimate to **30 frames**. Normalized scrubbing makes exact source frame rate independent of gameplay contact.

**Index contract:** simulation actions are zero-based `light0…light4`; DCC/manifest keys are one-based `light1…light5`. `clipForState()` performs this conversion. `branch1…branch3` retain their depth: they follow runtime light beats 2, 3, and 4 respectively. A branch completes with a **0.70 s** window in which J resumes the following light beat. Older assets without the new clips automatically resolve `light5 → light4 → heavy`, `branch1 → light3 → heavy`, `branch2 → heavy`, and `branch3 → heavy → light4`. `missingClips()` still reports absent new clips so authoring tools can require full coverage. Because of normalized scrubbing, 60 fps exports work identically.

Locomotion cross-fades over **90 ms**; action clips cross-fade over **45 ms**. Avoid long anticipation unless it fits before the listed contact percentage. Add exaggerated follow-through after contact—gameplay already permits cancels 45 ms after the hit.

### Procedural choreography reference and weapon alignment

`CharacterAnimation.ts` is the pose reference for replacement clips. Every canon route has eight authored silhouettes across its five lights and three branch depths; retarget the intent, not just a generic punch cycle. Contact frames use weight-bearing hips, bent support knees, counter-rotated shoulders/head, and follow-through after the authoritative hit. Angel’s wrist-mounted gun pivots counter-rotate recoil so barrels stay on target; Pentious’s cobra cane and all spear/trident/parasol/pistol/phone/cable grips use explicit wrist/socket pivots. Validate `SOCKET_Trail` in an attack pose as well as bind pose.

---

## 3. Export GLB (recommended for web)

1. Put the character, its single armature, sockets, and optional `FX_FullDemon` subtree in one collection.
2. Select that collection → **File → Export → glTF 2.0**.
3. Set:
   - **Format:** glTF Binary (`.glb`)
   - **Include → Selected Objects / Active Collection:** on
   - **Transform → +Y Up:** on
   - **Data → Custom Properties (Extras):** on
   - **Data → Apply Modifiers:** on for non-armature modifiers; keep Armature deformation intact
   - **Data → Compression:** **Off** unless you also configure `DRACOLoader`
   - **Materials:** Export; pack PNG/JPEG textures
   - **Animation → Animation Mode:** NLA Tracks (or Actions if every action belongs to the same armature)
   - **Animation → Export Deformation Bones Only:** off when shared modules need the full skeleton
   - **Animation → Optimize Animation Size:** optional, but inspect morph and socket tracks afterwards
4. Save to the folder contract above.
5. Open the GLB in a glTF validator/viewer and confirm: one scene, one armature, all clips, no missing texture URI, valid inverse bind matrices, `hazbinNoInk` extras, and no unintended cameras/lights.

**Texture support in the default loader:** PNG/JPEG albedo and emissive work out of the box. Mark albedo/emissive sRGB and masks `NoColorSpace`. KTX2/Basis, Draco, and Meshopt require attaching their decoder/loader to `GLTFLoader` in `loadModel`; do not enable those exporter options without wiring the decoder.

---

## 4. Import an existing FBX

### For the web runtime

Direct `.fbx` loading is supported (`FBXLoader` is dynamically imported for `.fbx` URLs), but GLB is preferred because material/texture and clip behavior are more predictable.

1. In Blender, set metric units first → **File → Import → FBX**.
2. Enable **Use Animation**. Leave **Automatic Bone Orientation** off initially so animation curves stay aligned; only change bone display orientation after confirming deformation.
3. Inspect scale: a 300 cm FBX should normalize to approximately 3 m. Do not apply arbitrary 100× scaling to individual meshes independently of the armature.
4. Merge duplicate armatures: parent all body/outfit skins to the single base armature; verify bone names and bind pose.
5. Separate eye/teeth/screen meshes and add `hazbinNoInk` extras.
6. Add `SOCKET_*` empties and NLA clip names from §2.
7. Play Light1–5, Branch1–3 and Ultimate; check hands, shoulders, coat tails, and weights. Re-export as GLB using §3.
8. If loading FBX directly, embed or co-locate every texture with valid relative URLs and set `manifest.height`; test all clips in Chromium, not only Node.

### For Unity / Unreal native projects

Keep the source FBX in centimetres with a T- or A-pose matching your project skeleton:

- **Unity:** import with Scale Factor **0.01** if source units are centimetres (or **1** after metre export), Rig → **Humanoid** for the shared base, Avatar Definition **Create From This Model**, bake axis conversion on, optimize game objects **off** for socket bones, and expose `SOCKET_*` transforms. Modular skins must use the exact imported Avatar/bone hierarchy.
- **Unreal:** FBX Import → **Skeletal Mesh**, Import Animations on for clip FBX, Skeleton = `SK_HazbinBase`, Convert Scene / Force Front XAxis as appropriate, Uniform Scale **1.0** when source is centimetres, Import Morph Targets on, and create Sockets on `SK_HazbinBase` matching the table above. Export animation-only FBX files against that same skeleton.

---

## 5. Manifest and playable registration

Start from [`public/models/manifest.example.json`](../public/models/manifest.example.json). JSON covers clips, colors, sockets, and demon nodes. Use TypeScript when supplying `Texture` objects such as `inkMask`.

```ts
// src/game/assets/authoredRigs.ts
import { NoColorSpace, SRGBColorSpace, TextureLoader } from 'three';
import { RigAssetLibrary, type RigAssetManifest } from './RigAssetAdapter';
import { setCharacterRigResolver } from '../entities/CharacterFactory';

export async function installAuthoredRigs(): Promise<RigAssetLibrary> {
  const library = new RigAssetLibrary();
  await library.preload({
    alastor: '/models/alastor/alastor.glb',
    // Add only cleared assets. Any omitted ID uses the procedural fallback.
  });

  const textures = new TextureLoader();
  const faceInkMask = await textures.loadAsync('/models/shared/tex/ink_mask_face.png');
  faceInkMask.colorSpace = NoColorSpace;
  faceInkMask.flipY = false; // Match glTF UV convention; verify in the roster preview.

  const alastor: RigAssetManifest = {
    height: 3.45,
    yawOffset: 0,
    clips: {
      idle: 'Idle', run: 'Run', sprint: 'Sprint', fall: 'Fall',
      light1: 'Light1', light2: 'Light2', light3: 'Light3', light4: 'Light4', light5: 'Light5',
      branch1: 'Branch1', branch2: 'Branch2', branch3: 'Branch3',
      heavy: 'Heavy', skill: 'Skill', defense: 'Defense',
      ultimate: 'Ultimate', hurt: 'Hurt', dead: 'Dead', demonIdle: 'DemonIdle',
    },
    sockets: {
      head: 'SOCKET_Head', weapon: 'SOCKET_Weapon', trail: 'SOCKET_Trail', back: 'SOCKET_Back',
    },
    materials: {
      Alastor_Suit: { color: '#8f2038', shadow: '#30132f', rim: '#8dffab', surface: 'fabric', thickness: 2.1 },
      Alastor_Face: { color: '#d9d1c5', rim: '#ff9baf', surface: 'skin', thickness: 1.8, inkMask: faceInkMask },
      Alastor_Eyes: { surface: 'eye', emissive: '#ff3b24', emissiveStrength: 2.5, outline: false },
      Alastor_Teeth: { surface: 'teeth', outline: false },
    },
    demonNode: 'FX_FullDemon',
    demonMorph: 'DemonGrin', // Optional; omit if the asset has no such morph.
    expressionMorphs: { express: 'Express', blink: 'Blink' },
    hideFacialCards: ['FaceCard_Normal', 'FaceCard_Demon'], // Only when sculpted facial geometry replaces them.
  };

  const manifests = { alastor };
  // Validate during development before the first playable frame.
  for (const [id, manifest] of Object.entries(manifests)) {
    const probe = library.instantiate(id, manifest);
    const missing = probe.missingClips();
    probe.dispose();
    if (missing.length) throw new Error(`${id} missing clips: ${missing.join(', ')}`);
  }

  setCharacterRigResolver((definition) => {
    const manifest = manifests[definition.id as keyof typeof manifests];
    return manifest ? library.instantiate(definition.id, manifest) : null;
  });
  return library;
}
```

`surface` selects the satin/SSS/CRT response preset (`skin`, `hair`, `fabric`, `metal`, `eye`, `teeth`, or `screen`). If omitted, the adapter infers it from semantic material names and metalness; explicit manifest values are recommended for hero assets. Glossy eye/teeth/screen materials default to no ink hull. Each converted geometry supplies local Y bounds for normalized painted gradients. `expressionMorphs` defaults to `Express` / `Blink`; absent channels are stored as `-1` and skipped safely. Legacy nodes named in `hideFacialCards` (or marked `hazbinFacialCard: true` in glTF extras) are hidden when replaced by dimensional facial geometry.

Install **before `new Game(...)`**, because the Hotel constructs Vaggie and Husk actors in its constructor. One simple `src/main.tsx` pattern is:

```tsx
const app = createRoot(document.getElementById('root')!);
const params = new URLSearchParams(location.search);
if (params.has('authored')) {
  const { installAuthoredRigs } = await import('./game/assets/authoredRigs');
  await installAuthoredRigs();
}
app.render(<App />);
```

Show a branded loading panel while awaiting assets. On failure, catch the error, leave the resolver unset, and render `<App />` with procedural fallbacks rather than leaving a blank screen. Dispose every active rig before calling `library.dispose()` during full application teardown.

---

## 6. Modular horns, wings, tails, suits, and Full Demon layers

### Rigid modules (horns, hats, guns, rigid wings)

1. Model the part in metres at the local socket origin. For a head horn, place its base at `(0,0,0)` and grow along local **+Y**.
2. Apply object rotation/scale; do not include the character armature in a rigid prop GLB.
3. Export a small GLB with named materials and `hazbinNoInk` only for truly un-inked emissive/glass pieces.
4. Attach it to a live `ExternalCharacterRig`:

```ts
await library.attachModule(rig, '/models/custom/horns_antlers.glb', {
  socket: 'head',
  position: [0, 0.22, -0.02],
  rotation: [0, 0, 0],
  scale: 1,
});

await library.attachModule(rig, '/models/alastor/alastor_demon.glb', {
  socket: 'root',
  demonOnly: true, // Added beneath demonGroup; setDemon toggles visibility.
});
```

Socket mounts synchronize after every animation update. Position and rotation follow the bone while module geometry remains in metre space, avoiding FBX 0.01-scale shrinkage.

### Skinned modular suits, hair, flexible tails, seraph wings

1. Duplicate the **shared base armature + bind pose** in the DCC scene. Do not rename, add, delete, or reorient bones.
2. Model the suit over the base body; transfer weights from the body, then hand-polish shoulders, hips, coat skirt, and extra limbs.
3. Bind the suit to that armature with **maximum 4 influences**. Delete duplicate base-body faces hidden beneath opaque cloth to avoid z-fighting and overdraw.
4. Export the suit GLB with its armature in the **identical bind pose** and identical bone names. No animation clips are required on the module.
5. Call `attachModule`. The adapter detects `SkinnedMesh` nodes and creates a new `Skeleton` whose bones point to the live character’s bones while retaining the module’s inverse bind matrices:

```ts
await library.attachModule(rig, '/models/custom/suit_victorian.glb');
```

If any bone is missing, the adapter throws a descriptive error instead of rendering a collapsed mesh. The module shares the base rig’s clips automatically. Export with deformation-bone filtering **off** so unused tailoring/extra-limb bones are preserved.

### Custom creator resolver

For a fully authored creator, make a small `CustomExternalCharacterRig` assembly function that:

1. Instantiates `base_sinner.glb` synchronously from a preloaded library.
2. Synchronously clones and attaches the selected already-preloaded horn/wing/tail/face/suit modules.
3. Applies `CustomCharacterConfig` palette values to material parameters (cache materials per slot; do not mutate shared source materials).
4. Returns it from `setCharacterRigResolver(definition, custom)` when `definition.id === 'custom'`.

`Game.updateCustom()` rebuilds the custom preview through this resolver, and deploying calls the same path. Preload all selectable modules before opening the creator so the resolver stays synchronous and never swaps back to procedural geometry mid-click.

---

## 7. Environment / modular-prop integration

Static world props do not need `ExternalCharacterRig`:

1. Export each modular kit piece at metre scale, pivot at its snap point (street curb corner, wall base, relay base), with LOD0/LOD1/LOD2 meshes and a simple collision hull.
2. Keep tile dimensions on the world grid: **3 m wall bay**, **6 m storefront**, **12 m building bay**, **36 m collision-cell multiple** for large blocks.
3. Load with `GLTFLoader`, retain environment PBR materials (or replace with district `MeshStandardMaterial`/`MeshToonMaterial`), and place into the district’s `group` (285 m chunk) or `detailGroup` (155 m detail) in `World.createCityDistrict`.
4. Register only solid gameplay blockers with `World`’s spatial-hash collider; do not register neon tubes, litter, decals, or VFX cones.
5. Use `InstancedMesh` for repeated lamps, road stripes, windows, Cannibal Town trim, and Carmine crates. Share geometries/materials; bake static vertex colors where possible.
6. Keep interactive relay geometry in `SignalTower`, whose state machine owns guard count, shield, destruction, lieutenant trigger, and claim beacon. Decorative clones belong in the district chunk.

---

## 8. Validation and troubleshooting

### Pre-flight checklist

- [ ] Feet on ground, +Z forward in glTF, expected height in roster and Hotel.
- [ ] `missingClips()` returns `[]`; contact poses line up with hit-stop/damage numbers.
- [ ] No root-motion translation; attack lunge comes from `Player`, not doubled clip motion.
- [ ] Skinned outline follows the mesh with no bind-pose ghost or double transform.
- [ ] Eyes, pupils, teeth, and screens have no black hull halo; mask uses linear color space.
- [ ] Hit flash and Full Demon affect all suit and module materials.
- [ ] `SOCKET_Trail` follows the weapon tip during all five light hits, all three branches, and Heavy.
- [ ] Outlines setting hides both static and skinned hulls; switching characters disposes old mixers/materials.
- [ ] Pause → Roster → Deploy/Back preserves gameplay transform and does not retain preview scale.
- [ ] Production `npm run build` emits dynamic GLTF/FBX loader chunks when the authored entry is enabled.

### Symptom → cause

| Symptom | Cause / fix |
|---|---|
| Mesh stays in T-pose | Custom vertex shader omitted Three skinning chunks; use current `CelMaterial` and a sibling bound `SkinnedMesh` hull. |
| Ink hull detaches | Hull parented under a skinned mesh instead of bound as a sibling; re-import through `RigAssetAdapter`. |
| Character is tiny/huge | FBX cm vs m; set `manifest.height`. Do not independently scale sockets. |
| Prop is 100× too small | Prop parented under a 0.01 FBX root; use adapter socket mounts or clean export transforms. |
| Black boxes over eyes/teeth | Add `hazbinNoInk = true`, set style `outline:false`, or paint R=0 in `inkMask`. |
| Attack visual hits late | Put contact pose at the exact normalized percentages in §2; keep one-shot scrubbing enabled. |
| Modular suit collapses | Bone names or bind pose differ; re-export against the shared base armature with all bones. |
| Washed-out texture / mask | Albedo/emissive must be sRGB; ink mask must be `NoColorSpace`. Never gamma-correct a mask. |
| Clip not found | Names are case-sensitive when explicitly mapped. Check GLB clip names and `manifest.clips`. |
| Enemy disappears at animation extreme | Imported mesh bounds too small; adapter disables frustum culling on skinned bodies/hulls. For native engines, increase bounds scale to 1.5. |
