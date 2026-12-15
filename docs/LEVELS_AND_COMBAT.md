# Pride Ring Level Bible, Encounters & Combat Specification

Executable sources: `src/game/data/districts.ts`, `src/game/data/characters.ts`, `src/game/world/World.ts`, `src/game/world/SignalTower.ts`, `src/game/entities/{Player,CompanionSystem,CharacterAnimation,NPC}.ts`, `src/game/data/combos.ts`, and `src/game/Game.ts`.

---

## 1. World topology and metrics

**Units:** metres, Y-up. Map north is **−Z**, east is **+X**. Playable clamp: `|X|, |Z| ≤ 390 m`; decorative ground disc radius **560 m**.

```text
                              NORTH (−Z)
                    DOWNTOWN  (0, −200)
                    LV1 • 666 Propaganda Relay
                         ╱            ╲
                        ╱              ╲
       VEE TOWER       ╱       HOTEL    ╲       CANNIBAL TOWN
     (−215, −40) ───────       (0, 0)    ─────── (215, −40)
       LV3 • Uplink            SAFE HUB            LV2 • Dinner Bell
                             ╱         ╲
                            ╱           ╲
            WEAPONS SECTOR (0, 220)       ╲
            LV4 • Foundry Control          ╲
                         ╲                ╲
                          ╲────── BORDER (255, 210) ──────
                                  LV5 • Extermination
```

### District centers and travel spawns

| ID | Center `(X,Z)` | Taxi spawn | Streaming notes |
|---|---:|---:|---|
| `hotel` | `(0,0)` | `(0,0,13)` | Always loads as active safe hub; heals while not dead |
| `downtown` | `(0,-200)` | `(0,0,-191)` | Tall art-deco canyon; first contract |
| `cannibal` | `(215,-40)` | `(215,0,-31)` | Low Victorian roofs, warm bone/crimson palette |
| `vee` | `(-215,-40)` | `(-215,0,-31)` | High cyan/magenta skyline + Vee landmark |
| `carmine` | `(0,220)` | `(0,0,229)` | Low industrial blocks, chimneys and furnace orange |
| `border` | `(255,210)` | `(255,0,224)` | Broken/tilted ruins, 28% missing blocks, Heaven rift |

Taxi spawns face `yaw = π` (toward −Z). Players can walk every connection; taxi is free and disabled only during an active Extermination attempt.

### Road graph

Eight seamless center-to-center roads:

```text
Hotel ↔ Downtown      Hotel ↔ Cannibal       Hotel ↔ Vee
Hotel ↔ Carmine       Carmine ↔ Border       Cannibal ↔ Border
Downtown ↔ Vee        Downtown ↔ Cannibal
```

- Road plane width **19 m**, Y **−0.025 m**.
- Curbs: width **0.45 m**, height **0.20 m**, offset **±9.7 m** laterally.
- Center dashes: **0.18 × 4 m**, one every **12 m**, starting 8 m from each endpoint; all dashes share one `InstancedMesh`.
- Road intersections are traversable; use native navmesh/road-spline junctions to clean overlapping planes in an art-final port.

### City block generator

Each non-Hotel district uses local grid indices `ix, iz ∈ [-3,3]`, skipping `ix==0 || iz==0` (the cross avenues): **36 candidate blocks** per district.

| Parameter | Value |
|---|---|
| Block-center spacing | **27 m** in X and Z, jitter **±1 m** |
| Building footprint | Width/depth **13–18 m** |
| Sidewalk skirt | Footprint **+2.4 m** in X/Z, height **0.24 m** |
| Relay plaza | Radius **22 m**, height **0.14 m** |
| Generic base height | **16–44 m**, rounded to nearest 2 m |
| Downtown height | **16–62 m**, art-deco roof crowns |
| Vee height | **28–74 m**, roof crowns and screen neon |
| Cannibal height | **8–16 m**, pyramidal Victorian roofs |
| Carmine height | **11–24 m**, chimney on every second block |
| Border height | **7–25 m**, 28% block omission, Z tilt **±0.045 rad** |
| Neon placement | Inner blocks (`abs(ix)==1 || abs(iz)==1`), every second eligible building; height `min(h−3, 7–16 m)` |
| Neon rays | Every fourth signed building; exact cone values in RENDERING.md |
| Street lamps | Spacing **27 m** city / **30 m** Hotel |

Collision uses XZ AABBs in a **36 m spatial hash**, matching building footprints. Do not make decorative roof crowns or neon signs solid.

### Streaming / visibility contract

| Object group | Range |
|---|---:|
| District base chunk | **285 m**, or always if it is the closest/active district |
| Detail group (lintels, crowns, neon, rays, lamps, rift) | **155 m** |
| Relay / beacon group | **310 m** |
| NPC simulation LOD | Skip non-dead NPCs beyond **135 m** |
| Hostile health bar | **22 m**, or **60 m** for lieutenants |
| NPC population | Lazy on first district activation; only active district updates |

Native ports should add hardware occlusion/HLOD as specified in `UNITY_UE5_PORTING.md`; WebGL depth testing plus distance/frustum/detail culling is the reference fallback.

---

## 2. Authored blockouts

### Hazbin Hotel safe hub

| Element | Position / size |
|---|---|
| Plaza | Cylinder radius **35 m**, height **0.16 m**, center `(0,0,0)` |
| Red carpet | **5.4 × 26 m**, center `(0,0.095,2)`; gold trim at X **±2.66 m** |
| Main Hotel block | **27 × 13 × 11 m**, center `(0,6.5,-17)` |
| Central tower | **10 × 25 × 10 m**, center `(0,12.5,-21)` |
| Side wings | **6.5 × 17 × 9 m**, centers `(±12,8.5,-19)` |
| Gold ledges | Main **29 × 0.6 × 12 m** at Y **13.1**; crown **11 × 0.5 × 11 m** at Y **25.1** |
| Roof | Four-sided cone radius **8.2 m**, height **7 m**, center `(0,28.7,-21)` |
| Hotel solid blocker | **29 × 15 m** XZ AABB centered `(0,-18)` |
| Main neon | `(0,15.2,-15.85)`, width **11 m** |
| Crown pentagram sign | `(0,30.3,-18)`, scale **0.92**, ring radius **3.25 m** |
| Front door | `(0,2.65,-11.46)`, **4.1 × 5.2 m**; columns X **−8.4, −4.5, 4.5, 8.4** |
| Vaggie | `(4.8,0,3.5)`, briefing interaction within **3.2 m** |
| Husk | `(-5.4,0,3.2)`, full heal + dialogue within **3.2 m** |
| Contract board | `(-4.2,0,7.4)`, opens map/contracts within **3.2 m** |
| Player start | `(0,0,13)`, facing Hotel |
| Hotel civilians | 6 around radius **19 m**, centered Z **+3 m** |
| Title showcase | Charlie at `(2.2,0,16)`, scale **1.9**; camera `(0,4.4,34)` → `(-4.8,8.2,-12)`, FOV **51°** |
| Roster/creator showcase | `(0,0,8)`, scale **1.12**; preview camera `(0,4.0,17.7)` → `(0,2.5,8)`, FOV **45°** (includes Zestial’s hat and demon antlers) |

The Hotel is a safe exterior hub in this vertical slice: the lobby/bar functions are represented by the front-door composition, Husk/Vaggie actors, and contract board without a separate loading screen. A native expansion can stream an interior data layer through the open doors while preserving the exterior plaza coordinates.

### Vee Tower landmark

Local `(-40,0,-40)` in the Vee district → world **`(-255,0,-85)`**:

- Core **15 × 78 × 15 m**, solid blocker **15 × 15 m**.
- Two cyan V-bars **1.3 × 18 × 0.3 m** at Y **62**, Z **7.65**, Z-rotation **±0.38 rad**.
- `VOXTEK ENTERPRISES` neon at local `(0,42,7.6)`, width **10 m**.

### Relay / Border beacon kit

Every hostile district center owns one `SignalTower`:

- Base cylinder radius **3.4–3.8 m**, height **0.65 m**; upper step radius **2.5–3 m**.
- Solid XZ blocker **7.6 × 7.6 m**; claim/event interaction radius **6.5 m** measured from center to player origin.
- Relay mast height **8.5 m**, octahedral core radius **1.05 m** at Y **8.3 m**, four propaganda screens **3.5 × 1.85 m** at Y **5.8 m**.
- Beacon mast height **6.5 m**, core radius **0.85 m** at Y **7.5 m**.
- Shield sphere radius **4.5 m**, Y-scale **1.35**, center Y **3.8 m**.
- Claim beam height **70 m**, radii **0.5 / 2.2 m**, initially hidden; turns gold when ready/claimed.
- Relay HP: **`130 + 35 × district.level`** → Downtown **165**, Cannibal **200**, Vee **235**, Carmine **270**. Border beacon cannot be damaged.

Objective marker floats `baseY + 0.28*sin(3t)` and spins `1.7 rad/s`; marker target Y is **+11.5 m** above relay origin (**+9.5 m** for event, **+4.8 m** for lieutenant, **+4.1 m** for Vaggie).

---

## 3. Encounter placement and enemy math

### Relay contract placement

For each non-Border hostile district with center `(cx,cz)`:

- **Linked guards:** 4 at levels 1–2; 5 at levels 3–4. For index `i`, `angle = 2πi/count + 0.35`, `radius = 11 + (i%2)*4`; position `(cx + cos(angle)*radius, 0, cz + sin(angle)*radius)`.
- **Outer ambushers:** 2 per district, **4 in Vee**. Lane X = `cx ± 6.5`; Z = `cz ± (46 + (i%2)*17)`. These are hostile and count toward Vee kills but do not hold the relay shield.
- **Civilians:** 9 per normal district (4 Border), alternating vertical/horizontal road lanes **±6.5 m**, spread from **−72 to +72 m**.
- **Lieutenant:** spawns **1.25 s** after relay destruction at tower `(0,0,+8)` relative offset; scale **1.20**, Full Demon material layer, 4 s taunt.
- **Claim:** lieutenant death sets `readyToClaim`; player inside **6.5 m** presses F.

### NPC stat formulas

Let `L = district.level` (Hotel 1, Downtown 1, Cannibal 2, Vee 3, Carmine 4, Border 5):

| Role | Max HP | Damage | Move speed | Soul reward |
|---|---:|---:|---:|---:|
| Civilian | 40 | — | 1.4 | 0 |
| Guard / ambusher | `62 + 22L` | `10 + 2.5L` | `3.8 + 0.15L` (drone 4.6) | `16 + 6L` |
| Lieutenant | `290 + 65L` | `21 + 2L` | 4.5 (AI ×1.08) | `90 + 20L` |
| Exorcist | `95 + 8L` (Border: **135**) | 17 | `3.8 + 0.15L` | `16 + 6L` |

Resulting relay guard HP: **84 / 106 / 128 / 150**; lieutenant HP: **355 / 420 / 485 / 550**. Lieutenant soul rewards: **110 / 130 / 150 / 170**. Downtown’s claimed +20% soul bonus applies to every kill thereafter.

### AI ranges and telegraphs

- Aggro: normal hostile **19 m**, lieutenant **38 m**, event enemy **90 m**; claimed non-event district sets normal aggro to **0** (existing damaged/charmed AI can finish its reaction).
- Melee windup **0.62 s**, ranged **0.85 s**, lieutenant AoE **1.05 s**. Telegraph pulses opacity `0.28 + 0.18*sin(progress*28)`.
- Recovery: lieutenant **0.38 s**, others **0.48 s**. Cooldown: lieutenant **1.05 s**, others **1.45–2.10 s**.
- Lieutenant uses an AoE every third attack (`attackCount % 3 == 2`), telegraph radius **4.8 m**, damage radius **5.2 m**, damage ×**1.35**.
- Ranged units attack from **3.8–12 m**, retreat below **6.5 m**, hold between **6.5–10.5 m**; projectile speed **14 m/s** (exorcist **17 m/s**).
- Charmed hostiles seek another hostile and deal **1.35×** damage to it. Slow multiplies movement by **0.48**. Marked targets take **1.30×** incoming damage. Poison ticks **5 damage every 0.65 s** without hit-stop.
- Launch gravity **23 m/s²**, landing stun **0.45 s**; horizontal knockback decays `exp(-7dt)`. Crowd separation activates below **0.85 m**.

### Civilian ecosystem

- Combat heat within **18 m**, or Full Demon / Power≥250 within **8 m**, triggers reactions.
- Deterministic every-third NPC (`numericID % 3 == 0`) films if more than **4 m** away; holds phone/`● REC LIVE!` sprite and faces the player.
- Others flee at **5.2 m/s**, then cower, then return to local wandering within ~9.5 m of home. Power≥100 within **4.5 m** can intimidate civilians into cowering.
- Combat alerts propagate within **18 m**. Charm and Velvette’s mark produce theatrical heart/trending sprites; lieutenants and newly aggroed enemies taunt.
- Native expansion hooks: bark cooldowns, VO priority, camera-phone screen shader, group ambush cues, and district-specific dialogue pools. Never let civilian reactions block the player capsule.

### Extermination Border event

- Start at beacon within **6.5 m**; state `{ time:60, wave:1, nextWave:50, kills:0 }`.
- Six waves at remaining time **60, 50, 40, 30, 20, 10 s** (wave increments when timer crosses `nextWave`).
- Count per wave: **`min(8, 3 + wave)`** → **4, 5, 6, 7, 8, 8** (38 total if all are defeated).
- Spawn ring: `angle = 2πi/count + wave*0.7`, `radius = 24 + (i%3)*5` → **24 / 29 / 34 m**, with vertical gold-white arrival beams. First spawn of waves 5–6 is named **Exorcist Vanguard**.
- Player must remain within **100 m** of `(255,210)` and alive. Leaving or dying clears event enemies and permits retry.
- Success: clear remaining event enemies with ascending beams; first clear claims Border, **250 Power + 360 souls**, Lucifer, and +20% ultimate gain. Replays award **100 souls**.

---

## 4. Player combat frame specification

### Global action rules

| Mechanic | Exact value |
|---|---:|
| Simulation step | **1/60 s** |
| Input buffer | **190 ms** |
| Coyote time | **120 ms** |
| Light durations | **0.29 / 0.30 / 0.34 / 0.47 / 0.58 s** (Demon ÷1.30) |
| Light contact | **38%** of steps 1–3; **46%** of steps 4–5 |
| Light chain continuation window | **550 ms** after beats 1–3; **720 ms** after beat 4; beat 5 closes the route |
| Combo queue opens | At **80% of contact time** (`actionTime >= hitTime*0.8`) |
| Post-hit cancel | Contact fired and `actionTime > hitTime + 45 ms` |
| Heavy branch | K during/recovering from beats 2–4: **0.56 s**, contact **40%**, damage **×1.16 / ×1.24 / ×1.32**; J within **700 ms** resumes the next light |
| Showstopper | Beat 5: **4.5 m** wide query, **10.5** knockback / **4.5** launch / **0.7 s** stun + kit-specific effect and full companion recall |
| Heavy duration / contact | **0.64 s / 44%** (Demon **0.50 s**) |
| Skill duration / contact | **0.72 s / 0.27 s** |
| Ultimate activation / blast | **1.00 s / 0.32 s**, invulnerable **1.10 s** |
| Light range | **3.15 m**, beat 4/Demon **3.8 m**, beat 5 **4.5 m**; soft facing within **5.2 m** |
| Heavy range / launch | **3.5 m** query, **8.4 m/s** launch (Demon **10.5**) |
| Hit-stop | Light **42 ms**, critical **75 ms**, launch **85 ms**; Velvette marked **95 / 120 ms** |
| Combo timer | **3.5 s** after hit (Velvette decays at 60% rate) |
| Hurt invulnerability | **580 ms** |
| Demon damage / taken damage | **×1.45 / ×0.72** |
| Demon cooldowns / movement | Skill **×0.62**, defense **×0.72**, speed **×1.15** |
| Ultimate charge | `dealt*0.34 + 8 on kill`, modified by Border buff |

Cancel priority when actionable: **Ultimate (if 100) → Defense → Skill → Heavy → Light (from idle)**. Hurt/dead/ultimate cannot be casually canceled. Dialogue and pause flush held/pressed input so no attack leaks out of menus.

### Defense kinds

| Kind | Action time | Defensive behavior |
|---|---:|---|
| `teleport` (Alastor, Angel, TV/arachnid custom) | 0.36 s | Dash **6.5 m** at 32 m/s; invulnerable action+0.10 s; static burst |
| `glitch` (Vox, Velvette) | 0.36 s | Dash **8 m** at 40 m/s; invulnerable; contact ticks deal **14** + **0.9 s** stun once per target threshold |
| `counter` (Rosie, Valentino, Vaggie, Carmilla, other customs) | 0.68 s | **0.34 s** perfect window; melee within 5.5 m takes counter damage (**38 Rosie / 36 Carmilla / 28 others**) + **1.5 s** stun |
| `shield` (Charlie, Pentious) | 1.15 s | **0.28 s** perfect parry; non-AoE held block takes **22% chip** but cannot reduce below 1 HP; 0.22 s block invulnerability |
| `barrier` (Lucifer, Husk, Zestial) | 0.90 s | **0.55 s** perfect/reflect window; reflected projectile velocity **×−1.4**, damage **×1.6**, gold ownership swap |

Perfect defense grants **18 ultimate** (before Border modifier), **13 style**, and healing (**Rosie 22**, **Charlie 14**, others **5**). Rosie also resets the light string. Enemy AoE ignores non-perfect shield chip protection; dodging/reflect timing matters.

### Persistent soul-contract companions

`Player` owns one `CompanionSystem` and rebuilds/disposes it on fighter swap. Units use full procedural cel/ink rigs, world collision, formation offsets, independent target/cooldown state, and the same outline setting as the player. AI flows `following → hunting → winding → attacking → recovering → regrouping`; recent player hits establish a **3 s focus target**, while idle contracts acquire nearby live enemies. Light beats 3–4 issue combo assists; beat 5, skill, ultimate, and heavy branches issue group/showstopper assists. A showstopper recalls recovering units as well as ready units, but never interrupts a unit already in its damaging attack state.

| Contract | Units | Autonomous / synchronized behavior |
|---|---:|---|
| Vox — Shok.wav | 1 | Hover-swims in formation, telegraphed breach bites (**16** normal / **25** showstopper), **20%** bonus vs marked prey, chain lightning to nearby rivals |
| Alastor — Little Shadow Crew | 3 | Staggered shadow pounces (**6** auto / **8** combo / **10** showstopper) alternating with homing voodoo sparks |
| Sir Pentious — Frank & Egg Boiz | 3 | Hopping formation, popgun volleys (**5**, Frank **6**; **7** combo), and showstopper ballistic shells with **9** AoE damage + poison/stun; signatures also shell the impact zone |

The HUD readout derives from live unit state (following, acquiring, winding, attacking, recovering, or regrouping), aggregate attack count, and normalized cooldown—not a decorative timer.

### Style ranks

Style score increases from damage (`2.5 + dealt*0.11`), move variety (**+3.5** when attack kind changes), and criticals (**+5**); it decays at **1.2/s** during an active combo and **5.5/s** otherwise (**×0.6** for Velvette). Taking damage multiplies style by **0.35** and clears combo.

Exact thresholds/labels are owned by `Player.style`; keep UI rank order **D → C → B → A → S → SS → SSS** and preserve the personal-best combo used for Angel’s 8-hit contract.

---

## 5. Playable kit balance table

Values below are base before district upgrades, crits, passives, and Full Demon. All kits implement Light ×5, three cancelable heavy branches, raw Heavy launcher, E signature, Q defense, Shift traversal, and R Full Demon.

| ID | HP / Move / Traverse | Light `[1,2,3,4,5]` / Heavy | Signature (cooldown, base damage) | Defense (cooldown) | Full Demon duration |
|---|---|---|---|---|---:|
| Charlie | 150 / 8.2 / 15.8 | `[11,12,15,24,34]` / 31 | Fireworks: 6.0 s, 40 + 8 homing rockets + aura | Shield, 3.5 s | 13 s |
| Alastor | 125 / 7.8 / 16.5 | `[10,12,14,23,33]` / 33 | Tendrils: 7.0 s, 46 AoE/pull/stun | Static teleport, 2.4 s | 14 s |
| Lucifer | 145 / 8.8 / 19.0 | `[12,14,16,26,36]` / 35 | 5 golden meteors: 7.5 s, 54 primary + blasts | Six-wing reflect barrier, 3.2 s | 15 s |
| Vox | 135 / 8.4 / 19.5 | `[10,13,14,25,35]` / 32 | Hypnosis cable cone: 7.0 s, 38 + 2 homing shark drones | Glitch dash, 2.2 s | 14 s |
| Rosie | 155 / 8.0 / 15.5 | `[11,12,16,22,32]` / 30 | Charm + 5-diner swarm: 8.0 s, 36 + homing hits | Draining counter, 2.8 s | 13 s |
| Valentino | 140 / 7.8 / 16.8 | `[10,12,15,24,34]` / 32 | Acid cone: 7.0 s, 42 + 5 s poison/2.5 s slow | Moth-smoke counter, 2.9 s | 13 s |
| Velvette | 120 / 9.2 / 20.0 | `[9,11,14,23,33]` / 29 | Viral flash: 6.5 s, 35 + 7 s mark | Holographic glitch, 2.1 s | 12 s |
| Vaggie | 145 / 8.6 / 17.5 | `[12,13,16,25,35]` / 34 | Piercing angelic spear: 5.5 s, 62 + launch | Spear counter, 2.5 s | 12 s |
| Angel | 125 / 9.0 / 19.0 | `[9,10,13,22,32]` / 29 | Piercing web + 7-round fan: 6.0 s, 18 web + 9/round | Web-vault teleport, 2.2 s | 13 s |
| Husk | 140 / 8.4 / 17.0 | `[11,12,15,25,35]` / 33 | 5 piercing cards: 6.0 s, 23.04/card + suit crits | Card reflect barrier, 2.8 s | 13 s |
| Pentious | 160 / 7.5 / 16.0 | `[12,13,15,26,36]` / 35 | 20 m death ray + Egg Boi shots: 8.0 s, 58 | Egg Boi shield, 3.6 s | 14 s |
| Carmilla | 140 / 9.1 / 19.6 | `[10,12,14,21,34]` / 33 | Ribbon Dance: 6.2 s, 46 AoE ×3 arcs | Poise counter, 2.35 s | 13 s |
| Zestial | 170 / 7.4 / 17.6 | `[13,14,17,25,37]` / 38 | Emerald Execration: 8.0 s, 52 AoE + slow/flee | Cloak reflect barrier, 3.3 s | 15 s |
| Custom | 145 / 8.5 / 18.0 | `[11,12,15,25,35]` / 33 | Archetype table below | Teleport (TV/arachnid) or counter, 2.5 s | 13 s |

### Passive implementation checklist

- **Charlie:** hit four heals `7 + 2×targets`; hit five heals `10 + 2×targets` and launches 3 homing fireworks (5 in Demon).
- **Alastor:** hit four echoes a 3-tendril portal for **12** bonus damage to surrounding enemies; Demon beat four adds follow-ups; beat five opens a larger 14-damage portal and recalls all three Little Shadows.
- **Lucifer:** airborne damage **×1.25**; extra air jump/glide; Demon follow-ups call a **16-damage** meteor dive; hit five adds golden sky pillars.
- **Vox:** stunned targets take **×1.20** from his attacks; cable whip arcs and Shok.wav reinforce broadcast control; hit five calls an electric breach and sky lightning.
- **Rosie:** perfect counter heals **22** and resets light-string progress.
- **Valentino:** poisoned enemies drop **×1.25** souls.
- **Velvette:** combo/style timers decay at **60%**; marked hits extend hit-stop to **95 ms** (**120 ms** launch).
- **Vaggie:** airborne/launched targets take **×1.20**.
- **Angel:** fourth-hit finisher fires one free **15-damage** ranged follow-up, independent of target count.
- **Husk:** every hit has **15%** double-damage chance (**50%** in Demon).
- **Pentious:** Frank and two Egg Boiz persist; every signature adds a bonus **16-damage** shot and squad shelling, while hit five recalls the full artillery squad.
- **Carmilla:** **×1.55** damage to exorcists; one extra air jump; hit five refunds **1.2 s** defense cooldown; branch hits spin through a 4.5 m radius.
- **Zestial:** **×1.20** damage to slowed/fleeing enemies; conjuration slows **4.5 s** and causes **2.4 s** flee; cloak glide/barrier; hit five leaves a detonating spider sigil.
- **Custom:** newly signed contracts grant **×1.10 Power**, rounded to nearest integer.

### Custom archetype signatures

| Archetype | Signature | Cooldown / damage | Runtime behavior |
|---|---|---|---|
| Demonic | Contractual Hellfire | 6.5 s / 42 | Sigil hellfire nova + homing fireworks |
| Animalistic | Predator’s Due | 6.5 s / 43 | Spectral fang/tendril AoE and pull |
| Avian | Murder of Crows | 6.0 s / 44 | Five piercing razor-feather cards |
| TV-Head | Dead Channel | 7.0 s / 40 | Hypnotic cone, stun, and static fan |
| Arachnid | Silken Foreclosure | 6.5 s / 43 | Piercing slow/web + venomous spine fan |
| Skeletal | Marrow Tax | 7.0 s / 49 | 20 m piercing rib/marrow beam + fragments |

Creator combinatorics: **6 archetypes × 4 horn sets × 4 wing sets × 3 tails × 3 suit cuts × 3 faces**, plus name and five color channels; feathered wings add an air jump and any wing enables glide.

---

## 6. Story, dialogue, and presentation beats

1. **Cold open / title:** live Hotel exterior, pentagram moon, 666 News crawl and broadcast card; menu exposes current Power/souls/turf.
2. **Prologue — “A Little Hotel Orientation”:** Charlie’s optimistic redevelopment pitch collides with Vaggie’s logistics and Husk’s pessimism. Completion unlocks Vaggie and 50 souls.
3. **Turf-war route:** Downtown → Cannibal Town → Vee Tower → Weapons Sector is the recommended threat ramp, not a hard gate. Each first discovery plays one district intro; each claim has a character-specific clear line.
4. **Broadcast antagonism:** Vee propaganda, static hit post FX, news tickers, and reactive filming make the city feel like an audience.
5. **Finale — Extermination Border:** gold/white Heaven palette breaks the crimson world; six timed wave cards escalate to Vanguard; Lucifer’s unlock and the 600-Power Zestial milestone close the free canon roster arc.
6. **Postgame:** all-turf free roam, feat cleanup (Valentino/Velvette/Angel), upgrades, creator builds, and repeatable Extermination drills.

Writing rules: keep each combat bark under ~2.5 seconds when voiced; do not bark more often than every **4–5 s**. Charlie is earnest/show-tune momentum; Alastor speaks in archaic radio-show courtesy; Vox in modern tech/media jargon; Rosie in immaculate cannibal hospitality; Angel in abrasive innuendo; Husk in exhausted gambler shorthand; Lucifer in theatrical royal showmanship. Original dialogue only—no episode transcript dumping.

---

## 7. Playtest acceptance matrix

| Area | Required pass |
|---|---|
| First run | New save spawns at Hotel; only Charlie/custom selectable; Vaggie marker and F/touch briefing work |
| Traversal | WASD/arrow parity, sprint kits, coyote ledge jump, Lucifer/Carmilla/custom air jump, eligible glide, road travel between all six districts |
| Combat | Five buffered hits with distinct poses, all three K-branch/J-resume depths, launcher/juggle, every signature, every defense/reflect/counter, Full Demon timer/end, style/combo reset on damage |
| Contracts | Guarded tower rejects damage; zero guards drops shield; destruction spawns one lieutenant; claim grants exact rewards/buff/unlock |
| Side unlocks | 8 Vee kills → Valentino; 8-hit combo → Angel; 300 Power → Velvette; 600 Power → Zestial; Carmine → Pentious + Carmilla; first turf → Husk |
| Extermination | Six waves, leaving fails, death fails, retry works, first clear unlocks Lucifer, replay pays 100 souls |
| Creator | Every module updates live 3D rig/outline/demon layer; palette persists; Sign & Deploy uses selected archetype skill |
| Screens | Title → roster/creator → play; pause/map preview restores exact position/yaw; 800 px-high desktop keeps Deploy visible; mobile safe areas |
| Persistence | Reload preserves claims, unlocks, kills, combo best, upgrades, custom config, settings; claimed guards do not re-aggro |
| Death | Lethal hit shows respawn overlay; respawn restores full modified HP at Hotel and clears active Extermination |
| Settings/resources | Cinema/performance, bloom, all character/NPC outlines, shake, sensitivity, mute/music; repeated swaps do not grow GPU resources |
| Performance | Prewarm shaders/PSOs; no first-skill compile hitch; target 60 fps on stated hardware (do not use software WebGL FPS as the benchmark) |
