# Rendering Bible — Theatrical World, Cinematic-Toon Cast

Source of truth: `src/game/rendering/{CelMaterial,StageMaterial,StageLighting,VolumetricMaterial,PostFX}.ts`, `src/game/core/CameraRig.ts`, `src/game/entities/{CharacterFactory,CharacterGeometry,CharacterFaces,CharacterDetails,CharacterAnimation,CompanionSystem}.ts`, and `src/game/world/{World,WorldDressing,SignalTower}.ts`.

## 1. Coordinate, color, and frame conventions

- Web runtime: **Y-up**, metres, character forward **+Z**, right-handed Three.js coordinates; camera clip range **0.1–900 m**.
- Authored material colors and albedo textures are **sRGB** and decoded to linear by Three.js. Ink masks are data (`NoColorSpace`).
- Custom direct-rendered shaders end with `#include <colorspace_fragment>` and no manual gamma `pow`. In the composer, scene passes write linear HDR and `OutputPass` performs ACES plus linear→sRGB once.
- Renderer: `ACESFilmicToneMapping`, exposure **1.0**, output `SRGBColorSpace`. `CelMaterial`, fine ink, sky/moon/ash, cavity black, neon, and beam shaders are explicitly art-directed (`toneMapped = false` for direct rendering); the composer output transform still applies to the completed HDR buffer.
- Character shading owns a stable key direction, view-space fill/rims, semantic surface response, and height fog. Architecture uses rough `MeshStandardMaterial` (`StageMaterial`) and responds to world lights plus the tracked stage spots.

### Scene lighting values

| Light / setting | Current value |
|---|---|
| Initial background / fog | `#16050f` / `FogExp2(#270916, 0.0048)` |
| District fog density | Hotel/Downtown/Carmine **0.0048**, Cannibal **0.0053**, Vee **0.0058**, Heaven border **0.0042**, menu **0.0058** |
| District fog color | Default `#270916`; Cannibal `#351923`; Vee `#131d2d`; Border `#302b3c` |
| Fog smoothing | color `1-exp(-1.2dt)`, density `1-exp(-1.5dt)`, background `1-exp(-0.25dt)` |
| Ambient | `#8c4161`, intensity **0.22** |
| Hemisphere | sky `#ef9a9f`, ground `#1b1024`, intensity **0.58** |
| Environment key | `#ffd1b1`, intensity **1.15**, position `(-80,140,60)` |
| Environment crimson rim | `#ee335d`, intensity **1.45**, position `(100,60,-100)` |
| Character key direction | `normalize(-0.42,0.82,0.38)` |
| Ground / roads | Seeded asphalt albedo; ground roughness **0.88**, metalness **0.08**; roads **0.53 / 0.09** |

Character contact remains an altitude-aware soft blob so fine contours stay clean. Architecture receives the tracked spot rig; performance gameplay disables those real-time spots and relies on world lights plus the analytic character rig.

---

## 2. Cinematic satin character surface — exact math

`CelMaterial` keeps its historical class name, but it is **not a stepped three-band shader**. It combines smooth wrapped diffuse, airbrushed vertical modulation, theatrical fill/rims, thin-edge subsurface warmth, roughness-controlled Blinn satin, emissive/CRT response, and fog.

For each fragment:

- `N`, `Nv`: normalized world/view normals after nonuniform-scale correction, skinning, and morph normals; flipped on double-sided backfaces.
- `V = normalize(cameraPosition - worldPosition)`, `Vv = normalize(-viewPosition)`, `L = normalize((-0.42,0.82,0.38))`.
- `T = texture(BaseMap,uv).rgb`; vertex color defaults to white. Packed faces additionally supply per-vertex `aFaceSurface = (roughness,specular,subsurface,rim)` and `aFaceEmission = (rgb,strength)`.
- `vPaintedY = saturate((localY - GradientMin) / max(0.0001, GradientMax-GradientMin))`. Procedural parts use authored local range `(-0.42,0.72)`; imported geometry uses its actual local Y bounds.

### Albedo, painted gradient, and smooth wrapped diffuse

```text
vertical         = smoothstep(0,1,vPaintedY)
paintedGradient  = lerp(0.70,1.08,vertical)
foldAO           = 1 - 0.10*(1-abs(N.y))*(1-vertical)
B                = BaseColor * VertexColor * T * lerp(1,paintedGradient*foldAO,Gradient)
S                = ShadowColor * VertexColor * lerp(1,T,0.78)
wrapped          = saturate((dot(N,L)+0.34)/1.34)
diffuse          = smoothstep(0.02,0.96,wrapped)
albedo           = lerp(S,B,0.22+0.78*diffuse)
skyFill          = N.y*0.5+0.5
color            = albedo*(Ambient*0.72 + skyFill*0.17)       // Ambient default 0.92
color           += B*StageKey*diffuse*0.30*StageBoost
```

Default shadow is luminance-aware so pale skin never turns muddy purple:

```text
luma       = dot(BaseColor,(0.2126,0.7152,0.0722))
shadowTint = #381a3b * min(1,luma*2.5)
Shadow     = lerp(BaseColor*0.52,shadowTint,0.30)
```

### Semantic surface presets

| Surface | Roughness | Specular | Subsurface | Gradient | Rim |
|---|---:|---:|---:|---:|---:|
| Skin | 0.70 | 0.15 | 0.24 | 0.10 | 0.72 |
| Hair | 0.68 | 0.18 | 0.34 | 0.30 | 0.88 |
| Fabric | 0.74 | 0.12 | 0.025 | 0.16 | 0.72 |
| Metal | 0.42 | 0.38 | 0 | 0.08 | 0.82 |
| Eye | 0.18 | 0.72 | 0 | 0 | 0.25 |
| Teeth | 0.40 | 0.28 | 0.06 | 0.05 | 0.32 |
| CRT screen | 0.26 | 0.34 | 0 | 0 | 1.10 |

### View-space fill, dual theatrical rims, SSS, and satin highlight

```text
fillDir   = normalize((-0.72,0.12,0.48))                 // view space
fill      = pow(saturate(dot(Nv,fillDir)*0.5+0.5),2)
color    += B*StageFill*fill*0.20*StageBoost

fresnel   = pow(1-max(dot(Nv,Vv),0),2.15)
leftEdge  = smoothstep(-0.15,0.82,dot(Nv,normalize((-0.86,0.34,0.22))))
rightEdge = smoothstep(-0.15,0.82,dot(Nv,normalize(( 0.82,0.28,0.26))))
pulse     = Demon*(0.24+0.10*sin(Time*8))
rimLight  = lerp(RimColor,StageRim,0.52)*(0.42+0.85*leftEdge)
rimLight += lerp(StageRim,StageFill,0.32)*rightEdge*0.62
color    += rimLight*fresnel*(RimStrength+pulse*min(RimStrength,1))*StageBoost

backLight  = pow(saturate(dot(V,-L)*0.5+0.5),3)
thinEdge   = pow(1-max(dot(Nv,Vv),0),1.7)*(0.45+0.55*abs(localY))
scatter    = lerp((1,0.36,0.28),B,0.48)
color     += scatter*Subsurface*(backLight*0.16+thinEdge*0.24)*(0.35+0.65*diffuse)

H          = normalize(L+V)
shininess  = lerp(110,14,saturate(Roughness))
satinSpec  = pow(max(dot(N,H),0),shininess)*(0.30+0.70*diffuse)
color     += lerp((1,0.88,0.80),StageKey,0.25)*satinSpec*Specular
color     += Emission
color      = lerp(color,(1,0.88,0.82),HitFlash)
```

For `surface === 'screen'`, rounded CRT corners discard outside the glass; scan `0.94+0.06*sin(uv.y*690+9t)`, a rolling band, glass vignette, cyan/magenta edge glow, and emission replace the ordinary emission add. Vox’s LEDs use separate packed emissive geometry above dark glass so bloom cannot merge them into a flat white screen.

### Character fog

```text
d     = length(cameraPosition-worldPosition)
fog   = clamp(1-exp(-(FogDensity*d)^2),0,0.90)
color = lerp(color,FogColor,fog)
```

The **0.90 cap** preserves distant character silhouettes while matching district haze.

---

## 3. Inverted-hull ink and facial masking

`OutlineMaterial` renders an optional second hull with `side = BackSide`, ink `#1b0c18`, and a deliberately fine contour. Procedural body parts pass authored thickness **2.0** by default (NPC hero parts commonly **1.8**, small props **1.2–1.5**); the material multiplies this by **0.55** and the vertex stage by **0.9**, making authored 2.0 approximately **0.5 CSS px**. Satin form and colored rims, not heavy black ink, carry the image.

### Clip-space extrusion

```text
clip           = Projection * ModelView * vec4(skinnedPosition, 1)
viewNormal     = normalize(NormalMatrix * skinnedNormal)
projected      = normalize((Projection * vec4(viewNormal, 0)).xy + 0.00001)
clip.xy       += projected * ((Authored*0.55) * 0.9 / ViewportPixels) * clip.w
gl_Position    = clip
```

Because NDC-to-pixel conversion multiplies by `ViewportPixels / 2`, the resulting CSS-pixel width is `Authored * 0.55 * 0.9 / 2` on each axis, independent of camera distance and viewport size. Keep `uResolution` equal to drawing-buffer CSS width/height used by the runtime; for very high-DPR native ports, multiply thickness by render-target DPR if you want physical rather than CSS-pixel thickness.

### Eyes and teeth mask contract

Two complementary masks are supported:

1. **Preferred geometry mask:** eyes, pupils, teeth, TV screens, and consolidated opaque facial meshes are separate meshes marked `outline: false` procedurally or `userData.hazbinNoInk = true` in glTF extras. They never generate an ink hull. This is the cleanest solution for expressive faces.
2. **Texture mask:** `OutlineMaterial.inkMask` samples the R channel and executes `discard` where `R < 0.5`. White = ink, black = no ink. Use this around hairline/face UV islands or thin protrusions. Import masks as linear data.

For skinned meshes, the adapter creates a **sibling `SkinnedMesh`** sharing geometry, skeleton, bind matrix, and bind mode. It does not parent a second skinned mesh under the first, avoiding double deformation. Skinned hull frustum culling is disabled because bind-pose bounds do not contain large attack arcs.

### Procedural faces, fabric, contact shadows, and rig batching

- `CharacterFaces.ts` builds **opaque dimensional faces**, not alpha decals. A 512×512 illustration space is mapped onto the sculpted head (`PHI_START = π/2−1.18`, `PHI_LENGTH = 2.36`, `THETA_START = 0.62`, `THETA_LENGTH = 1.98`, depth unit **0.0032**); eyes center at `(166,204)` / `(346,204)` and mouths at `(256,342)`. Extruded lids/brows/teeth and concentric lens meshes carry real depth, cavity-black sockets, glossy eyes, metallic rings, and emission. Compatible parts merge into one packed morphing face mesh; demonic characters add a hidden second eye mesh toggled through `demonOverlays`.
- Every procedural face mesh has named absolute morphs **`Express = 0`** and **`Blink = 1`**, explicitly restored after geometry merging. Effort poses drive `Express` while blinks are suppressed; idle procedural blinks drive only `Blink`. Imported meshes use manifest/userData morph indices (`-1` when absent), so the same `updateExpressions()` path never assumes a missing morph exists.
- Tailoring uses per-rig **64×256** canvas albedo modulation (`uBaseMap`) for airbrushed folds, pinstripes, scales, or diamonds; Vox scanlines/roll are analytic in `CelMaterial`. NPC face textures are cached by archetype + district accent for the app lifetime; all player/creator fabric textures are rig-owned and disposed on character replacement.
- Each rig has one soft radial contact-shadow plane. Its opacity and scale respond to root altitude (`scale = 1 / (1 + 0.32y)`, `opacity = 0.72 * max(0.16, 1 - 0.2y)`); the gameplay `Player` does not draw a second hard circular shadow.
- `CharacterRig.batchStaticMeshes()` merges opaque `ownedByRig` meshes **only within the same articulated group**, bucketed by material UUID, outline thickness, and render order. Geometry is transformed into pivot-local space; `noBatch` morphing faces, transparent glow/VFX, floating/spinning objects, nested sway groups, and socket hierarchies remain independent. Merged ink hulls are re-registered so the Outlines setting still works. Original and merged geometries are both tracked for disposal.
- Articulated elbow/knee chains remain independent of static batching. `CharacterAnimation.ts` drives normalized five-hit, three-depth branch, skill, ultimate, traversal and Full Demon poses; wrist weapon pivots (including Angel’s counter-rotated guns and Pentious’s cobra cane) preserve grip/barrel alignment through large arcs. Companion rigs use the same cel/ink materials and are explicitly included in outline toggles and GPU disposal.

- Full Demon scaling multiplies each wing/antler group’s authored `baseScale`, not an absolute scale. Lucifer’s three feathered wing pairs use solid pale-gold satin surfaces rather than additive glow planes; Charlie/custom horns and Alastor’s tendrils use tapered geometry.

---

## 4. Stage lighting, environment shaders, and volumetric rays

### District three-point stage rig

`StageLighting.ts` supplies the analytic character uniforms and three tracked `SpotLight`s that follow the active speaker/player. Colors damp at `1-exp(-3.8dt)`; rim mixes **32%** of the selected character’s glow.

| District | Key | Fill | Rim | Boost |
|---|---|---|---|---:|
| Hotel | `#ffd8b8` | `#64345f` | `#ff496f` | 1.04 |
| Downtown | `#ffc5a8` | `#353d78` | `#ff315c` | 1.08 |
| Cannibal Town | `#ffe2bd` | `#62354c` | `#e9b96e` | 0.98 |
| Vee Tower | `#b8efff` | `#741c68` | `#2ce8ff` | 1.10 |
| Carmine | `#ffd0a3` | `#3d465f` | `#ff7847` | 1.05 |
| Heaven border | `#fff4da` | `#53678f` | `#f5d78b` | 1.10 |

Cinematic shots add **0.08** boost. Demon Alastor switches to key `#c5d992`, fill `#422047`, rim `#7dff8a`, boost **1.18**. Vox uses fill `#851b70`, rim `#35eaff` (demon boost **1.17**); Charlie/Lucifer use key `#fff0d2`, rim `#ffd56e`.

Tracked spots are warm key **92 cd / 0.48 rad**, colored rim **125 cd / 0.54 rad**, and violet fill **34 cd / 0.68 rad**, all range **24 m**, penumbra **0.82**, decay **2**. Performance gameplay enables **0**; menu/preview enables **2**; cinema gameplay enables **2**, adding the fill only for cinematic shots/preview. The roster adds a rough black/gold circular stage, velvet-fold shader backdrop, arch, pillars, and warm bulbs. Uniform updates skip work once colors/boost settle below `0.0005`.

### Volumetric beam approximation

The web slice uses open, additive, double-sided cones—not froxel ray marching—but `VolumetricMaterial.ts` removes the old hard silhouettes:

```text
throughVolume = pow(abs(dot(normalize(worldNormal),V)),1.7)
edgeFade      = smoothstep(0.04,0.58,throughVolume)
axial         = smoothstep(0.02,0.24,uv.y)*(1-smoothstep(0.94,1,uv.y))
dust          = 0.88+0.12*hash(floor(uv*(36,80)+(0,0.7t)))
alpha         = Opacity*axial*edgeFade*dust
rgb           = BeamColor*1.18
```

All beams use `depthWrite = false`, so they do not contaminate DOF focus depth. Stage warm/red opacities are **0.038 / 0.048**; street rays **0.052**; Heaven rift **0.09**. World and stage beam materials unregister and dispose explicitly on teardown.

### Cinematic shot contract

`CameraRig` blends collision-resolved front three-quarter shots over gameplay rather than cutting to an uncontrollable camera:

| Parameter | Dialogue | Ultimate wind-up |
|---|---:|---:|
| Active when | Story dialogue in gameplay | `action === 'ultimate' && progress < 0.32` |
| Forward distance / lateral offset | 2.28 / 0.42 m | 3.45 / 0.95 m |
| Camera / target Y offset from head pivot | +0.07 / −0.13 m | +0.10 / −0.20 m |
| FOV | 37° | 43° |
| Enter / exit damping rate | 6.5 / 4.5 | 18 / 8 |
| DOF weight | 0.88 | 1.0 |

The ultimate cuts in quickly for the transformation, then pulls back as the AoE blast fires. Close-up shake is damped by up to **78%**, radio static by up to **82%**, and the objective beacon is hidden so neither obscures the face.

### Sky dome

Inverted sphere: radius **680**, segments **32 × 18**, `BackSide`, `depthWrite = false`, render order **−20**.

```text
h       = clamp(direction.y * 0.5 + 0.5, 0, 1)
horizon = (0.34, 0.035, 0.085)
zenith  = (0.045, 0.008, 0.032)
color   = lerp(horizon, zenith, smoothstep(0.42, 0.9, h))
uv      = direction.xz / max(0.14, direction.y + 0.35)
smog    = noise(uv * 2.2 + (Time*0.008, 0))
        + 0.5 * noise(uv * 4.8 - (Time*0.013, 0))
color  += (0.15, 0.018, 0.025) * smoothstep(0.55, 1.2, smog) * (1-h)
color  *= 0.82 + 0.18 * smoothstep(-0.2, 0.35, direction.y)
```

Noise is 2D value noise with cubic interpolation `f*f*(3-2*f)` and hash `fract(sin(dot(p,(127.1,311.7))) * 43758.5453)`.

### Pentagram moon — analytic SDF

Plane **155 × 155 m**, gameplay position `(80, 88, -350)`, menu position `(80, 140, -350)`, render order **−19**, no depth write/test.

For `p = (uv - 0.5) * 2`, star vertices are `0.295 * (cos θi, sin θi)`, `θi = π/2 + i*2π/5`. Draw segments `(0→2→4→1→3→0)` using point-to-segment distance `star`.

```text
ring      = 1 - smoothstep(0.009, 0.017, abs(r - 0.365))
innerRing = 1 - smoothstep(0.004, 0.010, abs(r - 0.335))
lines     = 1 - smoothstep(0.008, 0.017, star)
disc      = 1 - smoothstep(0.365, 0.380, r)
aura      = exp(-max(0, r - 0.36) * 9) * (1 - smoothstep(0.72, 1, r))
pulse     = 0.94 + 0.06 * sin(Time * 1.8)
discColor = (0.38, 0.025, 0.065)
neon      = (2.6, 0.2, 0.32) * pulse
color     = lerp(discColor, neon, clamp(max(lines, ring, innerRing*0.5), 0, 1))
color    += (0.8, 0.035, 0.075) * aura
alpha     = clamp(max(disc*0.74, lines, ring) + aura*0.32, 0, 1)
```

Values above 1 deliberately feed HDR bloom.

### Street rays, Heaven rift, and relay shield

- Street neon ray: open cone radius **3.5 m**, height **18 m**, radial segments **20**, district color, opacity **0.052**, using the edge-faded shader above; slight `0.3 rad` tilt, spawned on every fourth eligible building.
- Heaven rift: five edge-faded cones, radii **8, 10, 12, 14, 16 m**, height **110 m**, segments **20**, `#fff1c9`, opacity **0.09**; positions `(-35 + 20i, 55, -40 - 8i)`, inverted around Z. HDR halo torus `(18,0.35)` at `(0,58,-75)` remains a separate neon accent.
- Relay shield: scale-corrected world-normal Fresnel shell with a 28 × 14 spherical grid and vertical scan band. For `f = pow(1 - abs(dot(N,V)), 2.4)`, `pulse = 0.92 + 0.14*sin(4t)`, alpha is `(0.025 + 0.30f + 0.065grid + 0.045scan) * pulse`; RGB is `districtColor * 1.35 * (0.65 + 1.25f + 0.35grid)`. Additive beacon/rings, base rune ring, and six instanced pylons communicate guarded/exposed/claimable states.

Use depth-faded cones in native ports (`soft intersection = saturate((sceneDepth - particleDepth) / 1.5m)`) or the UE/Unity volumetric setups below when targeting high-end hardware.

### Street dressing and surface breakup

`WorldDressing.ts` generates seeded 512 px asphalt albedo (aggregate, tar seams, cracks, faded patches), 128 px manhole/steam maps, and original district posters. Roads use low-metalness textured PBR with instanced additive wet-neon reflection streaks; curbs are segmented around plaza radii rather than crossing walkable plazas. Crosswalks, lane paint, plaza inlays, bollards, hydrants, manholes, festoon cables/bulbs, vents/steam, roof machinery, and district-specific props use instancing or merged geometry inside the existing **155 m** detail band. The title skyline is instanced separately.

### Ash

**900** deterministic points (`seed = 666`), distributed over **760 × 45 × 760 m**. Upward speed is `0.35 + mod(initialX, 0.7)` m/s, horizontal drift `1.8*sin(0.35t + initialZ)`, point size `clamp(52 / -viewZ, 1, 4.5)` px. Fragment RGB `(1.5, 0.34, 0.18)`, alpha `(1 - 2*distanceFromCenter) * clamp(1 + viewZ/240, 0, 1) * 0.7`, additive.

---

## 5. Exact post-processing chain

### Pass order and targets

```text
WebGLRenderer
└─ Performance + Bloom OFF: render scene directly to sRGB canvas
└─ Otherwise: EffectComposer (RGBA16F / HalfFloatType + DepthTexture)
   1. RenderPass(scene,camera) → color + scene depth
   2. SceneDepthDOFPass        → Cinema only, when cinematic focus is active/fading
   3. UnrealBloomPass
   4. CinemaGradeShader        → linear HDR grade, glitch, damage, grain
   5. OutputPass               → ACES exposure 1.0 + linear→sRGB
   6. FXAA                     → Performance only; Cinema uses 4× MSAA
```

| Setting | Cinema | Performance |
|---|---:|---:|
| Device pixel ratio cap | 1.4 | 1.0 |
| HDR target / depth | RGBA16F + `UnsignedIntType` depth | Same when composer active |
| MSAA samples | 4 | 0 |
| FXAA | Off | On when composer active |
| DOF | 12-tap scene-depth close-up | Off |
| Bloom strength | 0.44 | 0.28 |
| Bloom radius | 0.38 | 0.30 |
| Bloom threshold | 1.12 | 1.20 |

`EffectComposer` clones the supplied target (including a distinct depth texture in Three r180), so `SceneDepthDOFPass.render()` binds **`readBuffer.depthTexture` every frame**, not a constructor-time texture. Additive VFX, glass glows, and beams keep `depthWrite = false`; thus transparent effects cannot pull the focal plane in front of the actor. This deliberately avoids `BokehPass`’s override-material depth path, which cannot exclude transparent VFX correctly.

`UnrealBloomPass` retains **5 mip levels**, factors `[1.0,0.8,0.6,0.4,0.2]`, white tint, and smooth high-pass width **0.01**. Radius interpolates `lerpBloomFactor(f)=mix(f,1.2-f,radius)`.

### Scene-depth circle of confusion and focus pull

Camera near/far are **0.1 / 900 m**. `CameraRig.focusDistance` targets the damped look point; `PostFX` smooths focus distance at rate **7** and strength at rate **5**. Maximum blur is `8.5 * min(DPR,1.4)` pixels.

```text
viewZ       = -perspectiveDepthToViewZ(texture(tDepth,uv).x,0.1,900)
focusRange  = 0.38 + 0.055*FocusDistance
delta       = viewZ - FocusDistance
farBlur     = smoothstep(focusRange,4.2*focusRange,delta)
nearBlur    = 0.68*smoothstep(0.55*focusRange,2.8*focusRange,-delta)
blurPixels  = max(farBlur,nearBlur)*MaxBlur*FocusStrength
```

Below **0.35 px**, the center texel passes through unchanged. Otherwise 12 golden-angle spiral taps (`angle=(i+0.5)*2.399963`, `radius=sqrt((i+0.5)/12)*blurPixels`) are weighted by each sample’s own CoC (`mix(0.28,1,smoothstep(0,centerBlur,sampleBlur))`) to reduce sharp-foreground bleeding.

### Cinema grade equations

Inputs: `Static ∈ [0,1]` (Vox/Alastor interference, damped during close-ups) and `Damage ∈ [0,1]`.

```text
tear       = step(0.975,hash((floor(uv.y*80),floor(Time*18))))
uv.x      += tear*sin(Time*60)*0.013*Static
aberration = 0.0007 + Static*0.006 + Damage*0.003
dir        = (uv-0.5)*aberration
rgb        = (sample(uv+dir).r,sample(uv).g,sample(uv-dir).b)

luma       = dot(rgb,(0.2126,0.7152,0.0722))
rgb        = lerp(luma,rgb,1.10)
rgb        = (rgb-0.18)*1.055+0.18
rgb       += (0.022,-0.005,0.016)*(1-smoothstep(0,0.3,luma))
rgb       += (0.025,0.010,-0.012)*smoothstep(0.55,1.4,luma)

centered   = originalUV-0.5
vignette   = smoothstep(0.78,0.22,length(centered*(1.0,0.82)))
rgb       *= lerp(0.69,1.0,vignette)
rgb       += (0.28,-0.04,-0.02)*Damage*(1-vignette)
rgb       += (hash(originalUV*Resolution+fract(Time)*173)-0.5)*0.018
rgb       += (hash((floor(originalUV.y*420),floor(Time*24)))-0.5)*Static*0.11
output     = max(rgb,0)
```

Respect reduced-motion preferences by disabling shake in settings; an accessibility build should also expose a `Distortion` toggle that zeroes tear, static-driven aberration, and static scanlines.

---

## 6. Unity URP exact material / renderer setup

Target: Unity 2022.3+ or Unity 6, URP, Linear color space, HDR on.

### Character material (`M_HazbinSatin`)

Expose `_BaseColor`, `_ShadowColor`, `_RimColor`, HDR `_EmissiveColor`, `_BaseMap`, `_EmissiveMap`, `_Ambient (0.92)`, `_RimStrength`, `_Roughness`, `_Specular`, `_Subsurface`, `_Gradient`, `_GradientRange`, `_StageKey`, `_StageFill`, `_StageRim`, `_StageBoost`, `_EmissiveStrength`, `_Flash`, `_Demon`, `_LightDirection = normalize(-0.42,0.82,0.38)`, and `_FogDensity`. Author defaults from the semantic table in §2; do not substitute one glossy PBR preset for every surface.

Use an **Unlit Shader Graph / HLSL custom function**, computing the explicit stylized lobes in linear space:

1. Correct world and view normals for skinning/morphing/nonuniform scale; flip both for backfaces on double-sided facial geometry.
2. Reproduce `vPaintedY`, `paintedGradient`, `foldAO`, `B`, and luminance-derived `S` exactly as in §2. Packed faces can either use UV/vertex-interpolated surface attributes or split into a small number of semantic submeshes.
3. Evaluate `wrapped = saturate((dot(N,L)+0.34)/1.34)` and `diffuse = smoothstep(0.02,0.96,wrapped)`. **Do not reintroduce hard threshold bands.**
4. Add ambient/sky fill, `StageKey` diffuse, and squared view-space `StageFill`. Drive stage colors from a global parameter block rather than adding forward lights to every crowd member.
5. Compute view-space `fresnel`, left/right edge lobes, demon pulse, thin-edge/backlit subsurface scatter, and roughness-mapped Blinn highlight exactly as in §2.
6. For CRT materials, apply rounded-corner clipping, scan/roll/glass vignette, and cyan/magenta edge emission. Otherwise add ordinary emission; then apply hit flash and fog capped at **0.90**. Output opaque linear color for early-Z.

Reference HLSL helpers:

```hlsl
float HazbinDiffuse(float3 n, float3 l) {
    float wrapped = saturate((dot(n,l) + 0.34) / 1.34);
    return smoothstep(0.02, 0.96, wrapped);
}
float HazbinFog(float d, float density) {
    float x = density * d;
    return min(1.0 - exp(-x*x), 0.90);
}
```

### Dimensional faces and morphs

Keep consolidated face renderers on **CharacterFaceNoInk** with opaque depth-tested materials. Preserve `Express` and `Blink` blend-shape names/channels through export and import; drive them independently as in `CharacterRig.updateExpressions()`. Normal and demon overlay meshes may coexist, but only the active overlay hierarchy is visible.

### Ink pass (`M_HazbinInk` + Renderer Feature)

Shader Graph alone does not author a multi-pass Lit shader cleanly; use two materials and a `RenderObjects` feature:

1. Put opaque character body/hair/clothing meshes on layer **CharacterInkSource**. Put consolidated eyes/teeth/faces and CRT screens on **CharacterFaceNoInk**.
2. Duplicate each skinned source renderer or use a second SkinnedMeshRenderer sharing `sharedMesh`, `bones`, and `rootBone`; assign `M_HazbinInk`, `Cull = Front`, `ZWrite On`, `ZTest LEqual`, queue **Geometry−1 (1999)**.
3. Vertex stage: apply Unity skinning automatically via SRP Batcher-compatible vertex input; transform normal to view then clip XY, normalize clip-projected XY, extrude `(AuthoredThickness*0.55) * 0.9 / _ScreenParams.xy * clip.w`. Set `Cull Front` so only the back hull appears.
4. Fragment: sample `_InkMask.r`; `clip(mask - 0.5)`; output `#1b0c18` in linear space.
5. In the URP **Forward Renderer**, add a **Render Objects** feature before opaques/post:
   - Filter Layer Mask: `CharacterInkSource`
   - Override Material: `M_HazbinInk`
   - Depth: Write **On**, Test **LEqual**
   - Stencil: optional Ref **1**, Comp **NotEqual**, Pass **Keep** if a character stencil is already used.
6. Keep face renderers out of the feature layer mask. Disable the feature and extra hull renderers when the game’s Outlines setting is off.

### URP post profile

- **Tonemapping:** ACES; scene-equivalent exposure **1.0**.
- **Depth of field:** Cinema only, custom full-screen pass using the camera depth texture and the 12-tap CoC/focus equations in §5. Bind the active scene depth after opaque rendering; exclude `depthWrite = false` VFX/beams. Performance disables DOF.
- **Bloom:** Threshold **1.12** (Cinema) / **1.20** (Performance), Intensity **0.44 / 0.28**, Scatter **0.38 / 0.30**, High Quality Filtering on for Cinema, max iterations **5**.
- **Color Adjustments:** Saturation **+10**. URP contrast pivots around 0.5, so reproduce `(c-0.18)*1.055+0.18` and split-tone offsets in a small Full Screen Pass before tonemapping rather than approximating with a different pivot.
- **Vignette:** Intensity **0.31**, Smoothness **0.56**, elliptical Y scale **0.82**; use custom formula above for exact parity.
- **Film Grain:** custom hash amplitude **0.018** before output transform.
- **Chromatic Aberration / glitch:** Full Screen Pass with exact `0.0007 + 0.006 Static + 0.003 Damage` UV offset and tear formula.
- **Anti-aliasing:** Cinema camera MSAA **4×**, FXAA off; Performance MSAA off + FXAA.

---

## 7. Unreal Engine 5 exact material / post setup

Target: UE 5.4+, deferred renderer, Lumen optional for native high preset, centimetres (`1 m = 100 uu`).

### `M_HazbinSatin` node graph

Material domain **Surface**, Blend Mode **Opaque**, Shading Model **Unlit**, Two Sided **On** only where the web facial material requires it. Explicit Unlit lobes prevent engine PBR defaults from destroying the illustrated skin/cloth hierarchy.

1. Transform and normalize world/view normals (`N`,`Nv`), view vectors (`V`,`Vv`), and convert the web Y-up key to UE Z-up: `KeyDir = (-0.42,0.38,0.82)` → normalize (**L**). Flip normals on backfaces where Two Sided is enabled.
2. Reproduce local-Y painted gradient/fold AO, albedo `B`, luminance-aware shadow `S`, smooth wrapped diffuse, ambient/sky fill, and `StageKey` contribution from §2. Remember that web `N.y` becomes `N.z` only if the entire shader works in imported UE world axes.
3. Implement view-space fill and both camera-relative rim lobes in a stable camera/Y-up basis, then add the demon pulse, thin-edge/backlit SSS, roughness-controlled Blinn satin, emission/CRT branch, hit flash, and **0.90-capped** fog. Connect final linear color to **Emissive Color**.
4. Preserve `Express` / `Blink` morph targets on opaque no-ink facial meshes and use the imported manifest’s semantic morph mapping where names differ.
5. Use **Material Parameter Collection** `MPC_Hazbin`: `Time`, `FogColor`, `FogDensity`, `KeyDirection`, `StageKey`, `StageFill`, `StageRim`, `StageBoost`. Per-character MID scalars: `Flash`, `Demon`, `RimStrength`, `Roughness`, `Specular`, `Subsurface`, `EmissiveStrength`.

### `M_HazbinInk` and custom depth/stencil

Unreal’s most robust per-character hull is a duplicate Skeletal Mesh component:

- Master material: Unlit, Two Sided **Off**. In a small **Custom** vertex-offset expression or material vertex normal path, extrude along clip-projected view normal; alternatively use the common world-space fallback `World Position Offset = VertexNormalWS * (ThicknessPixels * 0.5 * ViewDistance * tan(FOV/2) * 2 / ViewportHeight)`.
- Exact distance-compensated world offset at vertical FOV `F` and viewport height `H`:

```text
worldWidthAtDepth = 2 * distanceAlongView * tan(F/2) * (ViewportWidth/ViewportHeight)
metersPerPixelY   = 2 * distanceAlongView * tan(F/2) / H
WPO               = VertexNormalWS * ThicknessPixels * metersPerPixelY * 100 // uu
```

The clip-space formula in `CelMaterial.ts` is exact for face orientation; the WPO approximation is suitable for skinned UE meshes at narrow FOVs. For exact native parity, implement a global `FMeshPassProcessor`/vertex shader in a small plugin and extrude in clip space as in GLSL.

- Set hull component `Render in Main Pass = true`, `Render CustomDepth Pass = false`, `Cast Shadow = false`, collision **No Collision**, `Bounds Scale = 1.5` for attack poses, and reverse culling in the hull material (`Two Sided = true` with front-face discard, or flipped-winding hull mesh exported in DCC).
- Exclude eye/teeth/screen meshes from hull duplication; or sample a linear **InkMask** and `Mask < 0.5 → Opacity Mask 0` using `Masked` blend mode.

### `PP_Hazbin` post-process volume

Unbound volume, priority **10**:

- **Depth of field:** use a custom scene-depth PP material matching §5 for dialogue/ultimate focus pulls (12 golden-angle taps, smoothed focus/strength), or calibrate UE Circle DOF to the same focus range. Keep translucent VFX/beams out of focus depth and disable the pass in Performance.
- **Bloom:** Method **Standard**, Intensity **0.44** (Performance **0.28**), Threshold **1.12** (Performance **1.20**); use a custom 5-mip pass with radius/scatter **0.38 / 0.30** for strict parity.
- **Exposure:** Metering **Manual**, calibrated to web exposure **1.0** with a gray card; UE’s physical exposure units differ from Three.
- **Color Grading:** Global Saturation `(1.10,1.10,1.10,1)`; use a **Post Process Material** before tonemapping (`Blendable Location = Before Tonemapping`) for pivot-0.18 contrast and the exact shadow/highlight RGB offsets.
- **Vignette:** Intensity **0.31** as a starting match; exact elliptical `smoothstep(0.78,0.22,...)` lives in the PP material.
- **Film Grain / Chromatic Aberration / glitch tear:** PP material formulas above, driven by MPC `HitStatic` and `Damage`.
- **AA:** Cinema TSR (native quality) or MSAA **4×** on Forward VR/preview; Performance FXAA. Disable camera motion blur for clean ink and responsive combat.
- **Fog:** Exponential Height Fog, Fog Inscattering Color `#270916`, Fog Density **0.0048** after unit/art calibration, Fog Height Falloff **0.12**, Start Distance **0**. For native volumetric preset: Volumetric Fog on, Scattering Distribution **0.35**, View Distance **45,000 uu**, crimson local volumes per district; street/Heaven cones become Niagara translucent beams with the §4 view/axial fade plus a **1.5 m** scene-intersection fade, or spotlight volumetric scattering calibrated to the restrained web opacities.
