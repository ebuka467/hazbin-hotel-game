# Native Production Porting — Unity URP & Unreal Engine 5

The TypeScript runtime is the executable specification. Keep **simulation numbers, unlock conditions, district coordinates, action clocks, and shader parameters** identical; replace browser-specific rendering, input, physics, UI, and persistence with native equivalents.

For shader/node values, use [RENDERING.md](RENDERING.md). For source model/animation rules, use [ASSET_PIPELINE.md](ASSET_PIPELINE.md). For coordinates and encounters, use [LEVELS_AND_COMBAT.md](LEVELS_AND_COMBAT.md).

---

# Part A — Unity URP (Unity 6 / 2022.3 LTS+)

## A1. Exact project folder structure

```text
Assets/_Hazbin/
├── Art/
│   ├── Characters/{Charlie,Alastor,Lucifer,Vox,Rosie,Valentino,Velvette,Vaggie,Angel,Husk,Pentious,Carmilla,Zestial,Custom}/
│   ├── Environment/{Hotel,Downtown,Cannibal,Vee,Carmine,Border,Shared}/
│   ├── Materials/{Characters,World,VFX}/
│   ├── Shaders/{HazbinCel.shadergraph,HazbinInk.shader,HazbinSky.shadergraph,HazbinGrade.hlsl}
│   └── VFX/
├── Audio/{Music,SFX,VO,Mixers}
├── Data/
│   ├── Characters/                  # CharacterDefinitionSO assets
│   ├── Districts/                   # DistrictDefinitionSO assets
│   ├── Dialogue/                    # DialogueSequenceSO assets
│   └── Balance/                     # Curve/table assets
├── Input/HazbinControls.inputactions
├── Prefabs/{Characters,NPC,World,VFX,UI}/
├── Scenes/
│   ├── Boot.unity
│   ├── Persistent.unity
│   └── Districts/{Hotel,Downtown,Cannibal,Vee,Carmine,Border}.unity
├── Scripts/
│   ├── Core/{GameDirector,FixedStepDriver,EventBus,ServiceLocator}.cs
│   ├── Combat/{HazbinCombat,HitboxQuery,Health,StyleMeter,HitStopService}.cs
│   ├── Movement/{HazbinMotor,TraversalModule,SoftTarget}.cs
│   ├── AI/{NpcBrain,CivilianReaction,GuardBrain,LieutenantBrain,ExorcistWaveDirector}.cs
│   ├── Progression/{ContractService,UnlockService,SaveService,UpgradeService}.cs
│   ├── Rendering/{CelPropertyBridge,QualityProfile,OcclusionCell}.cs
│   ├── UI/{HudPresenter,RosterPresenter,CreatorPresenter,MapPresenter,DialoguePresenter}.cs
│   └── World/{DistrictStreamer,SignalRelay,HotelHub,TaxiService}.cs
└── Settings/{URP-Cinema,URP-Performance,Volume-Cinema,Volume-Performance}
```

Use assembly definitions: `Hazbin.Core` (no UnityEngine.UI dependency), `Hazbin.Gameplay`, `Hazbin.Presentation`, `Hazbin.Editor`. Core combat/progression tests should run without loading a scene.

## A2. Scene and Player component hierarchy

```text
Persistent
├── Systems
│   ├── GameDirector                 # FixedStepDriver, SceneFlow, EventBus
│   ├── Progression                  # SaveService, ContractService, UnlockService
│   ├── AudioDirector                # Music/SFX/VO AudioMixer routing
│   └── Pooling                      # VFX, projectiles, damage-number pools
├── World
│   ├── DistrictStreamer             # Additive district loading / detail cells
│   ├── GlobalLighting               # Key, crimson rim, sky, fog volume
│   └── TaxiStops
├── Player                           # Tag Player, layer Player
│   ├── CharacterController
│   ├── HazbinMotor                  # Ground/air/coyote/jump/glide/collision
│   ├── HazbinCombat                 # Action buffer, state, hit queries, style
│   ├── Health + UltimateMeter
│   ├── PlayerInput                  # Send Messages or C# callbacks; never UI events
│   ├── VisualRoot                   # Squash/stretch and demon scale only
│   │   ├── SK_Character             # Animator + CelPropertyBridge
│   │   ├── SK_InkHull_*             # Shared mesh/bones; no collision/shadows
│   │   ├── DemonLayer               # SetActive during Full Demon
│   │   └── Sockets
│   │       ├── SOCKET_Weapon → Trail_VFX + WeaponProp
│   │       ├── SOCKET_Head / SOCKET_Back / SOCKET_LeftHand
│   ├── DefenseVisual
│   ├── BlobShadow
│   └── CameraTarget                 # Local (0, 1.75, 0)
├── CameraRig
│   └── CinemachineCamera            # Or custom spring arm; FOV 52
└── UI
    ├── EventSystem                  # InputSystemUIInputModule
    ├── HUDCanvas                    # Screen Space Overlay, 1920×1080 reference
    └── ScreenCanvas                 # Title/Roster/Creator/Map/Pause/Dialogue
```

### CharacterController values

| Property | Value |
|---|---:|
| Radius | **0.55 m** |
| Height | **3.0 m** (adjust visual-only height separately) |
| Center | `(0, 1.5, 0)` |
| Skin Width | **0.04 m** |
| Min Move Distance | **0** |
| Step Offset | **0.35 m** |
| Slope Limit | **45°** |
| Collision layers | Player vs WorldSolid/EnemyHurtbox; ignore VFX/Decal/FaceNoInk |

`SK_Character` feet sit at local `Y=0`; do not offset the visual to compensate for a capsule centered elsewhere.

### Motor constants

- Fixed timestep: **0.0166667 s** (`Time.fixedDeltaTime`).
- Ground speed / traversal speed: read metres/second from `CharacterDefinitionSO` (same values as `characters.ts`).
- Demon speed × **1.15**; Charlie aura speed × **1.10**; airborne horizontal speed × **0.82**.
- Ground rotation damping: `1 - exp(-17 dt)`; traversal `1 - exp(-11 dt)`.
- Gravity **−24 m/s²**; glide gravity **−4.2 m/s²**, glide terminal fall **−2.1 m/s**.
- Jump velocity **8.8 m/s**, Charlie **9.4 m/s**, Lucifer/feathered air jump **8.5 m/s**.
- Coyote **0.12 s**; teleport invulnerability **0.80 s**, respawn **1.50 s**.
- Attack steering multiplier **0.22**, defense steering **0.10**; skill/ultimate/hurt lock normal steering.

### Cinemachine / camera

Use a custom third-person follow or Cinemachine ThirdPersonFollow:

- Field of View **52°**, Full Demon **55°**, Traversal **59°**; damp FOV with alpha **0.12 per 60 Hz step**.
- Shoulder distance **8.4 m**, zoom clamp **5.8–12 m**; pitch default **0.27 rad**, clamp **−0.06 to 0.72 rad**.
- Target local `(0,1.75,0)`, camera vertical offset equivalent `sin(pitch)*distance + 0.55`.
- Position damp `1-exp(-14dt)`, target damp `1-exp(-18dt)`.
- Obstruction layer `WorldSolid`, camera radius **0.32 m**, ignore Player/NPC/VFX.
- Shake impulse decays **3.6 units/s**, maximum positional component **0.22 m** / **0.18 m**; settings toggle disables it.

## A3. Input Actions asset

Create `HazbinControls.inputactions` with maps **Gameplay**, **UI**, **Dialogue**:

| Action | Type | Keyboard/mouse | Gamepad |
|---|---|---|---|
| Move | Value Vector2 | WASD + arrows 2D Vector composite | Left Stick |
| Look | Value Vector2 | Mouse Delta (pointer captured) | Right Stick |
| Zoom | Value Axis | Mouse Scroll Y | D-pad Up/Down (optional) |
| Light | Button | J / Mouse Left | West (X / Square) |
| Heavy | Button | K / Mouse Right | North (Y / Triangle) |
| Skill | Button | E | Right Shoulder (RB / R1) |
| Defense | Button | Q | Left Shoulder (LB / L1) |
| JumpGlide | Button | Space | South (A / Cross) |
| Traversal | Button | Shift | Left Stick Press |
| Ultimate | Button | R | LT+RT chord (or both stick presses) |
| Interact | Button | F | East (B / Circle) |
| Map | Button | Tab | View / Touchpad |
| Pause | Button | Escape | Menu / Options |
| Mute | Button | M | — |

Bind `started/performed` to enqueue an action once; do not infer a new button press from an analog value every frame. Age buffers on the simulation clock (frozen during hit-stop), so an input made just before or during freeze remains available when combat resumes.

## A4. Authoritative action clock and hit-stop (Unity C# reference)

Animation events are presentation callbacks, **not** authoritative damage timing. Fixed simulation determines contact, then tells the Animator/VFX what happened.

```csharp
using UnityEngine;

public enum HazbinAction { Light = 0, Heavy = 1, Skill = 2, Defense = 3, Jump = 4, Ultimate = 5 }

public sealed class HazbinActionClock : MonoBehaviour
{
    public const float FixedDt = 1f / 60f;
    public const float BufferSeconds = 0.190f;
    public const float CoyoteSeconds = 0.120f;
    private const int ActionCount = 6;

    // Fixed-size storage: no allocations or collection mutation inside the 60 Hz tick.
    private readonly float[] bufferRemaining = new float[ActionCount];
    private static readonly float[] LightDuration = { 0.29f, 0.30f, 0.34f, 0.47f, 0.58f };

    public float HitStopRemaining { get; private set; }
    public float CoyoteRemaining { get; private set; }
    public int ComboStep { get; private set; } = -1;
    public float ActionTime { get; private set; }
    public float ActionDuration { get; private set; }
    public bool ContactFired { get; private set; }
    public float NormalizedAction => ActionDuration <= 0f ? 0f : Mathf.Clamp01(ActionTime / ActionDuration);

    public void Queue(HazbinAction action) => bufferRemaining[(int)action] = BufferSeconds;
    public void RequestHitStop(float seconds) => HitStopRemaining = Mathf.Max(HitStopRemaining, seconds);

    public bool IsBuffered(HazbinAction action) => bufferRemaining[(int)action] > 0f;

    public bool Consume(HazbinAction action)
    {
        int index = (int)action;
        if (bufferRemaining[index] <= 0f) return false;
        bufferRemaining[index] = 0f;
        return true;
    }

    // Call from a custom 60 Hz accumulator. Do not advance this clock during hit-stop.
    public void SimulateTick(bool grounded)
    {
        for (int i = 0; i < ActionCount; i++)
            bufferRemaining[i] = Mathf.Max(0f, bufferRemaining[i] - FixedDt);

        CoyoteRemaining = grounded ? CoyoteSeconds : Mathf.Max(0f, CoyoteRemaining - FixedDt);
        ActionTime += FixedDt;

        if (ComboStep >= 0 && !ContactFired)
        {
            float hitTime = ActionDuration * (ComboStep >= 3 ? 0.46f : 0.38f);
            if (ActionTime >= hitTime)
            {
                ContactFired = true;
                // Run the combat sphere/cone query here. Animation never decides damage.
            }
        }
    }

    public void BeginLight(int step, bool demon)
    {
        ComboStep = Mathf.Clamp(step, 0, 4);
        ActionDuration = LightDuration[ComboStep] / (demon ? 1.30f : 1f);
        ActionTime = 0f;
        ContactFired = false;
    }

    // Presentation continues during hit-stop; input buffers should also age on unscaled time
    // at the outer input driver if you want presses made during freeze to expire naturally.
    public void TickPresentation(float unscaledDt)
    {
        HitStopRemaining = Mathf.Max(0f, HitStopRemaining - unscaledDt);
    }
}
```

**Important:** do **not** implement hit-stop with a global `Time.timeScale = 0`: that starves input, UI, camera, audio scheduling, and network/loading callbacks. Pause only combat/motor/AI accumulators; update camera, shader time, UI, and VFX at `unscaledDeltaTime` (VFX × **0.08** during hit-stop).

## A5. Animator Controller exact setup

Controller `AC_HazbinCharacter`:

| Layer | Blending / weight | Contents |
|---|---|---|
| `Locomotion` | Override, 1 | `Grounded` blend tree (`Idle` → `Run` by `Move01` 0..1) ↔ `Sprint`; `Air` state with `Jump`, `Fall`, `Glide`; `DemonIdle` sub-state |
| `Action` | Override, 1, full-body mask | Empty default + `Light1..4`, `Heavy`, `Skill`, `Defense`, `Ultimate`, `Hurt`, `Dead` |
| `FaceAdditive` | Additive, 1, head mask | Optional blink/lip-sync/emotion poses; never drives gameplay |

- Drive transitions with `Animator.CrossFadeInFixedTime(stateHash, duration, layer, normalizedTime)`: **0.09 s** locomotion, **0.045 s** actions. Avoid unrestricted Any State transitions with exit time enabled.
- Match the web adapter by using **PlayableGraph `AnimationClipPlayable`** for one-shots and setting normalized time from `NormalizedAction`; this guarantees DCC clip length cannot change the contact pose. Alternatively trim clips to exact runtime durations and set speed including Demon modifiers.
- `Move01`, `Grounded`, `Traversal`, `Demon`, `Squash` are floats/bools updated after fixed simulation. Apply squash on `VisualRoot`, not Animator scale curves.
- AnimationEvents may spawn cosmetic swing audio or non-gameplay flourishes, guarded against duplicate invocation on blend/scrub. Damage, hit-stop, launcher physics, cooldowns, and ultimate activation belong to C#.

## A6. Data assets and contract state machine

`CharacterDefinitionSO` mirrors `CharacterDefinition` exactly: ID, display strings, colors, stats, `comboDamage[4]`, heavy/skill values, defense kind/cooldown, traversal speed, ultimate duration/form/color, passive ID, prefab/Animator references.

`DistrictDefinitionSO` mirrors `DistrictDefinition` and adds additive scene/Addressables keys. Keep unlock checks in one server-like authoritative `UnlockService`, never in UI buttons.

Relay `SignalRelay` graph:

```text
Guarded (shield visible, tower invulnerable)
  └─ AliveLinkedGuards == 0 → Exposed
Exposed
  └─ RelayHP <= 0 → Destroyed (disable collider/shield, scorch decal, start 1.25 s boss delay)
Destroyed
  └─ boss delay elapsed → LieutenantActive (spawn exactly once from saved ContractState)
LieutenantActive
  └─ lieutenant dead → ReadyToClaim (gold beacon, F enabled inside 6.5 m)
ReadyToClaim
  └─ Interact → Claimed → unlock/reward/buff/save → dialogue → claimed visuals/AI
```

Persist contract phase and lieutenant-defeated flag if native saves can occur mid-district; the browser vertical slice saves claims and kills rather than mid-boss HP.

## A7. Unity world streaming, LOD, occlusion, and UI

- Keep `Persistent.unity` loaded; additively load district scenes within **285 m**, always including the active district. A district scene owns terrain chunk, static colliders, lighting probes, NavMesh chunk, and occlusion data.
- Nested `LODGroup`: district silhouette / simplified block beyond **155 m**, detailed props below **155 m**; tower scene object activates below **310 m**. Cross-fade LODs where it does not shimmer cel edges.
- Bake **Unity Occlusion Culling** per district with smallest occluder **4 m**, smallest hole **0.5 m**, backface threshold **100** for simple opaque blockouts; use dynamic occlusion on large doors and keep thin neon/alpha objects non-occluders. Runtime frustum + occlusion + LOD complements the distance streamer.
- Addressables: preload current roster rig and active district; release unused district refs only after VFX/AI despawn. Pool NPCs per archetype.
- UI Toolkit or uGUI CanvasScaler `Scale With Screen Size`, **1920×1080**, Match **0.5**, safe-area adapter for mobile. Update HUD at **75 ms** or on changed values, not string-building every frame.

## A8. Save and tests

Write versioned JSON atomically: serialize to `<save>.tmp` → flush → replace `<save>.json`, retaining one `.bak`. Use `Application.persistentDataPath`. Validate ranges and merge defaults exactly like `ProgressionStore.load`.

PlayMode/EditMode minimum suite: all 13 kits’ 5-hit/3-branch/heavy/skill/defense/ultimate paths and all three companion contracts; buffer at 190 ms boundary; coyote at 120 ms; all relay phases; Valentino/Angel/Velvette/Husk feats; Border six waves/leave/death/retry; save migration; pause preview restoration; creator combinatorics; 30/60/120/144 Hz action-clock equivalence.

---

# Part B — Unreal Engine 5 (5.4+)

## B1. Exact `/Game` folder structure

```text
Content/Hazbin/
├── Art/
│   ├── Characters/<ID>/{SK_<ID>,PA_<ID>,ABP_<ID>,Textures,Materials}
│   ├── Environment/{Hotel,Downtown,Cannibal,Vee,Carmine,Border,Shared}
│   ├── Materials/{M_HazbinCel,M_HazbinInk,M_HazbinSky,M_HazbinMoon,PP_Hazbin,MPC_Hazbin}
│   └── VFX/{NS_Impact,NS_Trail,NS_Tendrils,NS_Fireworks,NS_Static,NS_Ash,NS_HeavenRift}
├── Audio/{Music,SFX,VO,MetaSounds,SoundClasses,Submixes}
├── Blueprints/
│   ├── Characters/{BP_HazbinCharacter,BP_HazbinNPC,BP_Lieutenant}
│   ├── Abilities/{GA_LightCombo,GA_HeavyLauncher,GA_Signature,GA_Defense,GA_FullDemon}
│   ├── World/{BP_SignalRelay,BP_ExterminationBeacon,BP_HotelActor,BP_TaxiStop}
│   └── UI/{WBP_Title,WBP_Roster,WBP_Creator,WBP_HUD,WBP_Map,WBP_Pause,WBP_Dialogue}
├── Data/
│   ├── Characters/DA_<ID>            # UHazbinCharacterDefinition PrimaryDataAsset
│   ├── Districts/DA_<District>
│   ├── Dialogue/DT_Dialogue
│   └── Balance/Curve_ComboStyle
├── Input/{IMC_Hazbin,IA_Move,IA_Look,IA_Light,IA_Heavy,IA_Skill,IA_Defense,IA_Jump,IA_Traversal,IA_Ultimate,IA_Interact}
├── Maps/{P_PrideRing,WP_Hotel,WP_Downtown,WP_Cannibal,WP_Vee,WP_Carmine,WP_Border}
└── Systems/{BP_GameDirector,B_GameInstance,BPG_HazbinSave,BP_StreamDirector}
```

## B2. `BP_HazbinCharacter` component tree and values

```text
BP_HazbinCharacter : ACharacter (or AHazbinCharacter C++)
├── CapsuleComponent (Root)             # Radius 55 uu, Half Height 160 uu
├── CharacterMovement
├── Mesh (SkeletalMeshComponent)        # Relative Z -160 uu; orient authored +Z to UE +X
│   ├── AnimInstance = ABP_Hazbin
│   └── Materials = M_HazbinCel MIDs
├── InkMesh (SkeletalMeshComponent)     # Leader Pose Component = Mesh
│   ├── Master Mesh / Copy Pose from Mesh
│   ├── Cast Shadow = false, Collision = NoCollision, Bounds Scale = 1.5
├── DemonLayer (Skeletal/Static/Niagara components; AutoActivate false)
├── DefenseVisual (Niagara/StaticMesh)
├── WeaponSocket attachments           # Mesh sockets: SOCKET_Weapon, SOCKET_Trail, SOCKET_Head, SOCKET_Back
├── BlobShadow (DecalComponent)         # Fade/shrink with height
├── CameraTarget (SceneComponent)       # Relative Z +175 uu
└── CameraBoom (USpringArmComponent)
    └── FollowCamera (UCameraComponent) # FOV 52; post process PP_Hazbin
```

UE uses **100 uu = 1 m** and Z-up. District `(X,Z)` from web maps to `(X*100, Z*100, 0)` after choosing the project’s north/forward convention; mirror handedness consistently across meshes, minimap, and roads.

### SpringArm / camera

- Target Arm Length **840 uu**, min **580**, max **1200**.
- Socket Offset `(0,0,175)` plus custom vertical term `sin(pitch)*armLength + 55 uu` if implementing exact web orbit; otherwise use Boom pitch **−15.48°** and Camera Offset Z **+55 uu**.
- Probe Size **32 uu**, collision channel `ECC_Camera`, ignore pawns/VFX.
- Disable built-in camera lag for combat rotation; for exact positional damping, tick custom camera position with `Alpha = 1 - exp(-14*dt)` and look target `1 - exp(-18*dt)`.
- FOV **52**, Demon **55**, Traversal **59**. `bUsePawnControlRotation = true` on boom, **false** on character; orient character to movement/action soft target, not every camera twitch.

### CharacterMovement equivalent

| Property | UE value |
|---|---:|
| Max Walk Speed | `definition.stats.moveSpeed * 100` |
| Traversal custom Max Speed | `definition.traversal.speed * 100` |
| Gravity Scale | **2.44898** with project gravity −980 uu/s² → −2400 uu/s² |
| Jump Z Velocity | **880**; Charlie **940**; air jump **850** |
| Air Control | **0.82** (custom horizontal cap = ground speed × 0.82) |
| Max Acceleration | **6000** uu/s²; Braking Deceleration Walking **5000** uu/s² |
| Ground Friction | **8** |
| Orient Rotation to Movement | Off while attacking; custom exponential yaw interpolation otherwise |
| Glide | Custom movement mode `MOVE_Custom`: gravity **−420 uu/s²**, terminal Z velocity **−210 uu/s** |
| Max Step Height | **35 uu**; Walkable Floor Angle **45°** |

For deterministic combat parity across frame rates, keep gameplay clocks/queries in a **60 Hz accumulator component** and interpolate visual transforms. UE physics remains variable/substepped; query hit volumes with explicit sphere/cone overlaps against stored enemy transforms at each gameplay tick rather than relying on animation collision callbacks.

## B3. Enhanced Input and Gameplay Ability setup

`IMC_Hazbin` priority **0** while playing; `IMC_UI` priority **10** in menus/dialogue (clear Gameplay look/move). Match the Unity bindings in A3. Trigger rules:

- Buttons: **Pressed** → buffer action once; do not use `Triggered` every tick for attacks.
- Move/Look: **Triggered** → axes; add Dead Zone radial **0.12**, scalar Look sensitivity **0.75**.
- Traversal/Jump glide: `Started` + `Completed/Ongoing`; Jump Started buffers jump, hold state enables eligible glide.
- Ultimate: Chorded LT+RT (or sticks) with explicit **Pressed**, gated by `State.UltimateReady` and not `State.FullDemon`.

Use GAS on the native production port:

| Asset / tag | Responsibility |
|---|---|
| `UHazbinAttributeSet` | Health, MaxHealth, Ultimate, Power, Souls, StyleScore, DamageMultiplier, CooldownRate, Lifesteal |
| `GA_LightCombo` | Five-step combo counter, input buffer window, explicit hit-timer tasks, Light5 showstopper, combo-reset window |
| `GA_HeavyLauncher` | Raw contact at 44%, vertical launch 8.4 m/s (Demon 10.5); Branch1–3 after beats 2–4 at 40% contact and 0.70 s J-resume window |
| `GA_Signature_<Archetype>` | Instanced tendril/meteor/hypnosis/firework/charm/acid/viral/spear/web/card/ray/blade-dance/ancient-magic behavior |
| `GA_Defense` | Cooldown GE, parry window tag, counter/reflect/shield/step branch |
| `GA_FullDemon` | Duration GE, tag `State.FullDemon`, 1.1 s activation invulnerability, model/Niagara/MID swap |
| `GE_DistrictBuff_*` | Infinite-duration granted passive on contract claim; exactly one stack |

Core tags:

```text
Action.Light.1..5, Action.Branch.1..3, Action.Heavy, Action.Skill, Action.Defense, Action.Ultimate
State.HitDone, State.CanCancel, State.Hurt, State.Dead, State.Invulnerable
State.ParryWindow, State.Reflecting, State.FullDemon, State.Traversal
Contract.Downtown.Claimed ... Contract.Border.Claimed
Status.Stunned, Status.Launched, Status.Poisoned, Status.Slowed, Status.Charmed, Status.Marked
```

Cooldowns use fixed seconds from data assets, modified by `CooldownRate`; Full Demon signature cooldown multiplier **0.62**, defense **0.72**. GameplayCue handlers spawn Niagara, camera shake, hit-static MPC, and audio.

### Companion actors and deterministic assists

Port `CompanionSystem` as player-owned pooled actors/components (`BP_Shokwav`, `BP_LittleShadow`, `BP_EggBoi`), never as independent save-game characters. Tick their `Following / Hunting / Winding / Attacking / Recovering / Regrouping` state machines on the same 60 Hz gameplay accumulator; only presentation interpolation is frame-rate dependent. Replicate `ActionSequence`, focus-target ID, assist style (`Auto`, `Combo`, `Showstopper`) and per-unit attack state. A showstopper recalls non-attacking units, while an in-flight damaging attack completes rather than double-firing. Route companion damage through the same hit-resolution interface with the companion origin for knockback/parry attribution, and pool/despawn every unit, trail, projectile and ink hull on fighter swap.

## B4. `ABP_Hazbin` AnimGraph

```text
Locomotion State Machine
├── Grounded
│   ├── Idle ↔ DemonIdle (bool FullDemon)
│   ├── Jog BlendSpace1D (Speed / Move01)
│   └── Traversal BlendSpace / kit traversal state
└── Airborne
    ├── JumpStart → Fall
    └── Glide (kit/custom wing capability)

State Machine Output
→ Blend Poses (FullDemon additive bone/morph layer where needed)
→ Slot 'FullBodyAction'  (GA one-shot montages or explicit Sequence Evaluators)
→ Apply Squash Stretch (Control Rig / VisualRoot component scale, not physics capsule)
→ Copy/Leader Pose to InkMesh
→ Output Pose
```

- State transition duration **0.09 s**; action montage/sequence blend-in **0.045 s**, blend-out **0.06–0.09 s** after cancel/hit.
- Use **Sequence Evaluator (explicit time)** fed `ActionProgress` from `GA` for strict contact parity, matching `ExternalCharacterRig`. Montage `AnimNotify` can trigger cosmetic weapon whoosh; authoritative hit comes from an ability task/timer at 38/46/44/37.5/32%.
- Set `bLoop=false` on one-shots; Dead holds final frame. Root Motion **Off / Ignore Root Motion**—the controller supplies lunge and defense dash.
- Drive `DemonMorph` 0→1 with `FMath::FInterpTo(current, active?1:0, dt, 12)`. Increase mesh bounds scale **1.5** for large tendrils/antlers/attack arcs.

## B5. Relay Blueprint / C++ node graph

Use one authoritative `AHazbinContractDirector` in C++ or `BP_GameDirector`; UI calls RPC-like local commands but never grants rewards itself.

```text
Event BeginPlay
→ Load SaveGame
→ For each District Data Asset:
   Spawn/Register BP_SignalRelay
   Apply persisted phase and buffs

BP_SignalRelay.TakeCombatDamage(Damage, Causer)
→ Branch Phase == Exposed
   [False] → Play Shield Cue + throttled toast (3 s) → Return
   [True]  → HP = Max(0, HP-Damage) → Hit Cue + 45 ms HitStop
           → Branch HP == 0
              [True] → Set Phase Destroyed (DoOnce)
                     → Disable Shield + Collision; Niagara explosion + Scorch Decal
                     → Delay/Timer 1.25 s → SpawnLieutenant (DoOnce)
                     → Bind OnLieutenantDied → Set Phase ReadyToClaim

BP_SignalRelay.Interact(Player)
→ Distance <= 650 uu AND Phase == ReadyToClaim
→ ContractDirector.ClaimDistrict(DistrictID)
   → Guard !AlreadyClaimed
   → Append Claimed; Add Power/Souls
   → Unlock district IDs; if first claim unlock Husk; if Power>=300 unlock Velvette
   → Apply infinite GE buff; reconcile guards/civilians; gold beacon
   → SaveGame atomic/async → District-clear dialogue
```

Do not use an unguarded `Delay` as the sole persistence source: store the phase before starting the lieutenant timer so exiting during the 1.25 s window cannot duplicate or lose a boss.

## B6. Extermination Border Blueprint

State struct `FExterminationState { bool Active; float Time=60; int Wave=1; float NextWave=50; int Kills; }`:

1. Interact within **650 uu** of beacon and not already active → set state, spawn wave 1, lock taxi.
2. On each 60 Hz tick: `Time -= 1/60`; when `Time <= NextWave && Wave < 6`, increment Wave, subtract **10** from `NextWave`, spawn `min(8, 3 + Wave)` exorcists.
3. Compute horizontal player distance from district center `(255,210)`; if **>100 m (10,000 uu)** → fail, clear event enemies, unlock retry.
4. On player death → fail with distinct line; on `Time <= 0` → deactivate/clear event NPCs → first completion claims Border + Lucifer + Power/souls; replay grants **100 souls**.
5. Spawn waves in a ring outside immediate melee range, with visible gold-white telegraphs; never spawn inside solid Hotel/building collision.

## B7. World Partition, HLOD, Nanite, occlusion, and Niagara

- Map footprint: approximately **900 × 900 m** (`90,000 uu` square), matching the playable district centers and `WORLD_LIMIT=390 m` plus outskirts.
- Persistent map `P_PrideRing`: lighting, sky, moon, audio, manager actors, global navigation. One World Partition spatial level per district (`WP_*`) plus shared road cells.
- Runtime Grid cell size **12,800 uu (128 m)**, loading radius **28,500 uu (285 m)**. Keep active district cells forced loaded during dialogue/taxi fades. Detail actor data layer radius **15,500 uu (155 m)**; relay actor always relevant below **31,000 uu (310 m)**.
- Use **HLOD** for building clusters and distant skyline; Nanite for opaque static architecture on Cinema/High. Keep conventional LODs for skeletal meshes, thin neon cards, translucent rays, and low preset.
- Enable engine frustum + hardware occlusion culling; large Hotel/towers/buildings are occluders, not additive beams or alpha windows. Add Precomputed Visibility only if profiling proves benefit in dense canyons; use distance cull volumes for small props (detail **155 m**).
- Collision: simple boxes/capsules on `WorldSolid`; no per-triangle player collision on decorative trim. Relay blocker footprint matches the web **7.6 × 7.6 m** registration (3.8 m base radius) unless a native art pass changes its base.
- Niagara ports:
  - `NS_Impact`: pooled burst, light hit **9** sparks / **5 m/s**, critical **20 / 8 m/s**, hit flash matched to material.
  - `NS_Trail`: ribbon sourced from `SOCKET_Trail`, width **0.36 m** normal / **0.65 m** Demon; activate only contact window or traversal.
  - `NS_Tendrils`: **8** base / **13** Demon strands, radius **5.5 m** base, scaled Demon.
  - `NS_Ash`: **900** ambient particles in a camera-following **760 m** volume, matching ash math; cull by relevance.
  - `NS_HeavenRift`: five additive cones + halo, optional volumetric spotlight rays on High.
  - Scorch: deferred/decal projection at ground, depth-faded, pooled; do not spawn unique materials per hit.
- Audio: MetaSounds port the 124 BPM cabaret scheduler or replace with licensed original stems; route `Music`, `SFX`, `VO`, `UI` into submixes under a master mute. Duck music **−4 dB** for dialogue and **−2 dB** during ultimate, attack **15 ms**, release **250 ms**.

## B8. Engine-agnostic 60 Hz loop (C++ reference)

Use this in Unity (adapted), Unreal, or another engine when exact frame-independent action timing matters:

```cpp
constexpr double kStep = 1.0 / 60.0;
constexpr double kMaxFrame = 0.050;
constexpr int kMaxSteps = 5;

void TickGame(double realDt) {
    realDt = std::clamp(realDt, 0.001, kMaxFrame);
    presentationTime += realDt;             // Camera, UI, shader clocks keep moving.

    if (!IsGameplayActive()) { Render(); return; }
    ConsumeInputIntoBuffers();               // FixedUpdate ages buffers on simulation time.

    if (hitStop > 0.0) {
        hitStop = std::max(0.0, hitStop - realDt);
        vfx.Update(realDt * 0.08, camera);
    } else {
        accumulator = std::min(accumulator + realDt, kStep * kMaxSteps);
        int steps = 0;
        while (accumulator >= kStep && steps++ < kMaxSteps) {
            FixedUpdate(kStep);              // Motor, action clock, AI, hits, contracts.
            accumulator -= kStep;
            if (hitStop > 0.0 || DialogueActive() || !IsGameplayActive()) {
                accumulator = 0.0;
                break;
            }
        }
    }
    Render();                                // Optionally interpolate visual transforms.
}
```

### Port acceptance gates

1. At 30, 60, 120, and 144 fps, a recorded input script produces the same contact ticks, combo count, cooldown completion, and contract result.
2. Buffered Light pressed within 190 ms before cancel executes exactly once; a jump within 120 ms after leaving a ledge succeeds.
3. Every district can be completed seamlessly by road and by taxi; all 13 canon characters unlock without purchases or debug commands.
4. Every rig masks eyes/teeth, deforms its outline, and keeps contact poses aligned at all quality levels.
5. Claim/reload, Border leave/death/retry, creator randomization, master mute, keyboard/mouse/gamepad/touch (where shipped), and reduced-shake modes pass.
6. Profile GPU/CPU on minimum target hardware: no per-frame React/UMG/Canvas layout churn, unbounded VFX growth, duplicate boss spawns, or shader compilation during first combat use (PSO precache / shader warmup required).
