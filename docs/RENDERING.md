# Rendering Bible — Crimson World, Illustrated Cast

Source of truth: `src/game/rendering/{CelMaterial,PostFX}.ts`, `src/game/entities/{CharacterFactory,CharacterGeometry,CharacterFaces,CharacterDetails,CharacterAnimation,CompanionSystem}.ts`, and `src/game/world/{World,WorldDressing,SignalTower}.ts`.

## 1. Coordinate, color, and frame conventions

- Web runtime: **Y-up**, metres, character forward **+Z**, right-handed Three.js coordinates.
- Material colors and authored color textures are supplied in **sRGB**; Three.js decodes them to linear before shading. Mask textures are data (`NoColorSpace`).
- Direct-rendered custom shaders end with `#include <colorspace_fragment>`. When rendering into the composer’s linear HDR target, Three selects linear output; when rendering to the default framebuffer it selects sRGB. Do not add a second manual gamma `pow(color, 1/2.2)` pass.
- Renderer: `ACESFilmicToneMapping`, exposure **1.06**, output `SRGBColorSpace`. Cel/ink/sky/moon/ash materials set `toneMapped = false` because their art-directed values are intentional; the composer’s `OutputPass` applies the configured output transform to the HDR scene.
- Character shading uses its own directional vector and height fog so it remains stable when district lights change. Environment PBR uses scene lights and Three’s `FogExp2`.

### Scene lighting values

| Light / setting | Exact value |
|---|---|
| Background | `#16050f` |
| Exponential height-fog approximation | `FogExp2(#270916, 0.0048)`; district fog color lerps at `1 - exp(-1.2 dt)` |
| Ambient | `#8c4161`, intensity **0.65** |
| Hemisphere | sky `#ef7a83`, ground `#241027`, intensity **1.3** |
| Environment key | `#ffd1b1`, intensity **2.2**, position `(-80, 140, 60)` |
| Environment crimson rim | `#ee335d`, intensity **1.1**, position `(100, 60, -100)` |
| Cel key direction | `normalize(-0.42, 0.82, 0.38)` |
| Ground | `#332330` × seeded asphalt map, roughness **0.88**, metalness **0.08** |
| Roads | `#604254` × seeded asphalt map, roughness **0.53**, metalness **0.09** |

The web slice uses blob contact shadows and unshadowed key/rim lights to keep character ink clean and frame cost predictable. The native ports below specify selective shadow-casting key lights.

---

## 2. Three-band cel surface — exact math

For every fragment, let:

- `N = normalize(worldNormal)` after nonuniform-scale correction, GPU skinning, and morph normals.
- `V = normalize(cameraPosition - worldPosition)`.
- `L = normalize((-0.42, 0.82, 0.38))`.
- `T = texture(BaseMap, uv).rgb`, or `(1,1,1)` for unmapped procedural meshes.
- `B = BaseColor * T`.
- `S = ShadowColor * lerp(1, T, 0.65)`.

Default `ShadowColor` when not explicitly authored:

```text
ShadowColor = lerp(BaseColor, #351538, 0.66) * 0.72
```

### Vertex normal under nonuniform scale

For model matrix columns `M0, M1, M2`:

```text
scaleSq = (dot(M0.xyz,M0.xyz), dot(M1.xyz,M1.xyz), dot(M2.xyz,M2.xyz))
worldNormal = normalize(mat3(modelMatrix) * (skinnedNormal / max(scaleSq, 0.0001)))
```

GPU deformation order is Three.js standard: morph instance → morph normal → skin base → skin normal → morph position → skin position. Static procedural meshes compile those chunks out.

### Wrapped diffuse and three bands

```text
w      = dot(N, L) * 0.5 + 0.5
bandM  = smoothstep(0.365, 0.377, w)
bandL  = smoothstep(0.685, 0.697, w)
M      = lerp(S, B, 0.58)
albedo = lerp(S, M, bandM)
albedo = lerp(albedo, B, bandL)
```

Each threshold has a **0.012-wide** antialiased edge. This produces shadow, middle, and lit bands—not a smooth PBR diffuse lobe.

### Violet fill, hard rim, illustrated specular, emissive, hit flash

```text
skyFill   = N.y * 0.5 + 0.5
color     = albedo * (Ambient + skyFill * 0.16)       // Ambient default 0.86

fresnel   = 1 - max(dot(N, V), 0)
rim       = smoothstep(0.63, 0.68, fresnel)
lightSide = smoothstep(-0.35, 0.15, dot(N, L))
pulse     = Demon * (0.22 + 0.12 * sin(Time * 8))
color    += RimColor * rim * (RimStrength + pulse) * (0.4 + 0.6 * lightSide)
                                                        // RimStrength default 0.42
H        = normalize(L + V)
specBand = smoothstep(0.925, 0.94, dot(N, H)) * bandL
color   += lerp((1.0, 0.78, 0.65), RimColor, 0.25) * specBand * Specular
                                                        // Specular default 0.14
color    += Emissive * texture(EmissiveMap, uv).rgb * EmissiveStrength
color     = lerp(color, (1.0, 0.88, 0.82), HitFlash)
```

Default rim is `#ff9baf`; character palettes override it. Full Demon adds the 8 rad/s pulse, while `CharacterRig` grows antlers/wings and exposes demon geometry.

### Character fog

```text
d      = length(cameraPosition - worldPosition)
fog    = clamp(1 - exp(-(FogDensity * d)^2), 0, 0.93)
color  = lerp(color, FogColor, fog)
```

The **0.93 cap** prevents distant silhouettes from disappearing completely into the world fog.

---

## 3. Inverted-hull ink and facial masking

`OutlineMaterial` renders a second hull with `side = BackSide`, ink `#130912`, and default thickness **2.0 px** (NPC hero parts commonly **1.8 px**, small props **1.2–1.5 px**).

### Clip-space extrusion

```text
clip           = Projection * ModelView * vec4(skinnedPosition, 1)
viewNormal     = normalize(NormalMatrix * skinnedNormal)
projected      = normalize((Projection * vec4(viewNormal, 0)).xy + 0.00001)
clip.xy       += projected * (Thickness * 2 / ViewportPixels) * clip.w
gl_Position    = clip
```

Because NDC-to-pixel conversion multiplies by `ViewportPixels / 2`, the extrusion remains `Thickness` pixels regardless of camera distance and viewport size. Keep `uResolution` equal to drawing-buffer CSS width/height used by the runtime; for very high-DPR native ports, multiply thickness by render-target DPR if you want physical rather than CSS-pixel thickness.

### Eyes and teeth mask contract

Two complementary masks are supported:

1. **Preferred geometry mask:** eyes, pupils, teeth, TV screens, and alpha facial cards are separate meshes marked `outline: false` procedurally or `userData.hazbinNoInk = true` in glTF extras. They never generate an ink hull. This is the cleanest solution for expressive faces.
2. **Texture mask:** `OutlineMaterial.inkMask` samples the R channel and executes `discard` where `R < 0.5`. White = ink, black = no ink. Use this around hairline/face UV islands or thin protrusions. Import masks as linear data.

For skinned meshes, the adapter creates a **sibling `SkinnedMesh`** sharing geometry, skeleton, bind matrix, and bind mode. It does not parent a second skinned mesh under the first, avoiding double deformation. Skinned hull frustum culling is disabled because bind-pose bounds do not contain large attack arcs.

### Procedural faces, fabric, contact shadows, and rig batching

- `CharacterFaces.ts` paints original 512 px expressions onto curved spherical head decals (`renderOrder = 3`, alpha-tested, no depth write, polygon offset). These replace stacks of eye/mouth primitives with one expressive surface. Demonic characters receive a second cached eye decal (`renderOrder = 4`) toggled through `CharacterRig.demonOverlays`; it is invisible in normal form and uses slit pupils/radio irises in Full Demon form.
- Tailoring uses per-rig 256 px canvas albedo modulation (`uBaseMap`) for subtle weave, pinstripes, scales, or diamonds. NPC face textures are cached by archetype + district accent for the app lifetime; all player/creator face, demon-eye, fabric, and Vox scanline textures are rig-owned and disposed on character replacement.
- Each rig has one soft radial contact-shadow plane. Its opacity and scale respond to root altitude (`scale = 1 / (1 + 0.32y)`, `opacity = 0.72 * max(0.16, 1 - 0.2y)`); the gameplay `Player` does not draw a second hard circular shadow.
- `CharacterRig.batchStaticMeshes()` merges opaque `ownedByRig` meshes **only within the same articulated group**, bucketed by material UUID, outline thickness, and render order. Geometry is transformed into pivot-local space; transparent facial/glow decals, floating/spinning objects, nested sway groups, and socket hierarchies remain independent. Merged ink hulls are re-registered so the Outlines setting still works. Original and merged geometries are both tracked for disposal.
- Articulated elbow/knee chains remain independent of static batching. `CharacterAnimation.ts` drives normalized five-hit, three-depth branch, skill, ultimate, traversal and Full Demon poses; wrist weapon pivots (including Angel’s counter-rotated guns and Pentious’s cobra cane) preserve grip/barrel alignment through large arcs. Companion rigs use the same cel/ink materials and are explicitly included in outline toggles and GPU disposal.

- Full Demon scaling multiplies each wing/antler group’s authored `baseScale`, not an absolute scale. Lucifer’s three feathered wing pairs use solid pale-gold cel surfaces rather than additive glow planes; Charlie/custom horns and Alastor’s tendrils use tapered geometry.

---

## 4. Environment shaders and volumetric-looking rays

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

### Neon rays / Heaven rift

The web reference uses cheap **volumetric-looking open cones**, not a ray-marched froxel volume:

- Street neon ray: open cone radius **3.5 m**, height **18 m**, radial segments **16**, color `districtColor * 1.2`, opacity **0.045**, additive, double-sided, no depth write, slight yaw tilt `0.3 rad`. Spawned on every fourth eligible building.
- Heaven rift: five open cones, radii **8, 10, 12, 14, 16 m**, height **110 m**, segments **20**, `#fff1c9 * 1.8`, opacity **0.14**, additive; positions `(-35 + 20i, 55, -40 - 8i)`, inverted around Z. Halo torus `(18, 0.35)` at `(0, 58, -75)`.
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
└─ Otherwise: EffectComposer (HalfFloatType)
   1. RenderPass(scene, camera)
   2. UnrealBloomPass
   3. CinemaGradeShader (linear HDR)
   4. OutputPass (ACES + linear→sRGB)
   5. FXAA (Performance only; Cinema uses 4× MSAA instead)
```

| Setting | Cinema | Performance |
|---|---:|---:|
| Device pixel ratio cap | 1.4 | 1.0 |
| HDR target | RGBA16F / `HalfFloatType` | RGBA16F when composer active |
| MSAA samples | 4 | 0 |
| FXAA | Off | On when composer active |
| Bloom strength | 0.62 | 0.42 |
| Bloom radius | 0.45 | 0.45 |
| Bloom threshold | 0.92 | 0.92 |

`UnrealBloomPass` uses **5 mip levels**, factors `[1.0, 0.8, 0.6, 0.4, 0.2]`, white tint, and high-pass smooth width **0.01**. `radius = 0.45` interpolates mip contribution with `lerpBloomFactor(f) = mix(f, 1.2 - f, radius)`.

### Cinema grade equations

Inputs: `Static ∈ [0,1]` (Vox/Alastor interference) and `Damage ∈ [0,1]`.

```text
tear       = step(0.975, hash((floor(uv.y*80), floor(Time*18))))
uv.x      += tear * sin(Time*60) * 0.013 * Static
aberration = 0.0007 + Static*0.006 + Damage*0.003
dir        = (uv - 0.5) * aberration
rgb        = (sample(uv+dir).r, sample(uv).g, sample(uv-dir).b)

luma       = dot(rgb, (0.2126, 0.7152, 0.0722))
rgb        = lerp(luma, rgb, 1.10)                    // +10% saturation
rgb        = (rgb - 0.18) * 1.055 + 0.18              // pivot-0.18 contrast
rgb       += (0.022, -0.005, 0.016) * (1 - smoothstep(0, 0.3, luma))
rgb       += (0.025, 0.010, -0.012) * smoothstep(0.55, 1.4, luma)

centered   = originalUV - 0.5
vignette   = smoothstep(0.78, 0.22, length(centered * (1.0, 0.82)))
rgb       *= lerp(0.69, 1.0, vignette)
rgb       += (0.28, -0.04, -0.02) * Damage * (1-vignette)
rgb       += (hash(originalUV*Resolution + fract(Time)*173) - 0.5) * 0.018
rgb       += (hash((floor(originalUV.y*420), floor(Time*24))) - 0.5) * Static * 0.11
output     = max(rgb, 0)
```

Respect reduced-motion preferences by disabling shake in settings; for an accessibility build, also expose a `Distortion` toggle that multiplies tear, aberration, and static scanlines by zero.

---

## 6. Unity URP exact material / renderer setup

Target: Unity 2022.3+ or Unity 6, URP, Linear color space, HDR on.

### Character material (`M_HazbinCel`)

Expose properties:

```text
_BaseColor(Color)       _ShadowColor(Color, default derived offline)
_RimColor(Color)        _EmissiveColor(Color HDR)
_BaseMap(2D white)      _EmissiveMap(2D white)
_Ambient(Float 0.86)    _RimStrength(Float 0.42)   _Specular(Float 0.14)
_EmissiveStrength(0)    _Flash(0)       _Demon(0)
_LightDirection(Vector normalize(-0.42,0.82,0.38))
_FogDensity(Float 0.0048)
```

In **Shader Graph**, use an **Unlit** target (you are computing the light lobe explicitly):

1. `Normal Vector (World)` → `Normalize` → **N**.
2. `Position (World)` → subtract `Camera Position` → negate → `Normalize` → **V**.
3. `_LightDirection` → `Normalize` → **L**.
4. `Dot(N,L)` → `Multiply 0.5` → `Add 0.5` → two `Smoothstep` nodes with edges `(0.365,0.377)` and `(0.685,0.697)`.
5. `Sample Texture 2D(_BaseMap, UV0, sRGB)` → multiply `_BaseColor` → **B**. Multiply texture by **0.65**, add **0.35**, multiply `_ShadowColor` → **S**.
6. `Lerp(S,B,0.58)` → `Lerp(S, result, bandM)` → `Lerp(result, B, bandL)`.
7. Split `N.y` → `Multiply 0.5 + 0.5` → `Multiply 0.16 + _Ambient` → multiply albedo.
8. `Dot(N,V)` → `Saturate` → `One Minus` → `Smoothstep(0.63,0.68)`.
9. `Dot(N,L)` → `Smoothstep(-0.35,0.15)` → `Multiply 0.6 + 0.4`; multiply by rim, `_RimColor`, and `_RimStrength + _Demon*(0.22+0.12*sin(Time*8))`; add to color.
10. Compute `H = Normalize(L+V)`, `Smoothstep(0.925,0.94,Dot(N,H)) * bandL * _Specular`, tint with `Lerp((1,0.78,0.65),_RimColor,0.25)`, and add. Add emissive texture × `_EmissiveColor` × `_EmissiveStrength`; `Lerp(color,(1,0.88,0.82),_Flash)`.
11. Compute `d = Distance(Camera, PositionWorld)` and fog exactly as above; connect to Unlit **Base Color**, Alpha = 1. Keep material opaque for best early-Z.

For speed, use `Custom Function` node → **File** with this HLSL instead of a large graph:

```hlsl
float HazbinBand(float w, float2 edges) { return smoothstep(edges.x, edges.y, w); }
float HazbinFog(float d, float density) {
    float x = density * d;
    return min(1.0 - exp(-x * x), 0.93);
}
```

### Ink pass (`M_HazbinInk` + Renderer Feature)

Shader Graph alone does not author a multi-pass Lit shader cleanly; use two materials and a `RenderObjects` feature:

1. Put opaque character body/hair/clothing meshes on layer **CharacterInkSource**. Put eyes, pupils, teeth, screens, and facial cards on **CharacterFaceNoInk**.
2. Duplicate each skinned source renderer or use a second SkinnedMeshRenderer sharing `sharedMesh`, `bones`, and `rootBone`; assign `M_HazbinInk`, `Cull = Front`, `ZWrite On`, `ZTest LEqual`, queue **Geometry−1 (1999)**.
3. Vertex stage: apply Unity skinning automatically via SRP Batcher-compatible vertex input; transform normal to view then clip XY, normalize clip-projected XY, extrude `Thickness * 2 / _ScreenParams.xy * clip.w`. Set `Cull Front` so only the back hull appears.
4. Fragment: sample `_InkMask.r`; `clip(mask - 0.5)`; output `#130912` in linear space.
5. In the URP **Forward Renderer**, add a **Render Objects** feature before opaques/post:
   - Filter Layer Mask: `CharacterInkSource`
   - Override Material: `M_HazbinInk`
   - Depth: Write **On**, Test **LEqual**
   - Stencil: optional Ref **1**, Comp **NotEqual**, Pass **Keep** if a character stencil is already used.
6. Keep face renderers out of the feature layer mask. Disable the feature and extra hull renderers when the game’s Outlines setting is off.

### URP post profile

- **Tonemapping:** ACES; custom pass exposure **1.06**.
- **Bloom:** Threshold **0.92**, Intensity **0.62** (Cinema) / **0.42** (Performance), Scatter **0.45**, High Quality Filtering on for Cinema, max iterations **5**.
- **Color Adjustments:** Saturation **+10**. URP contrast pivots around 0.5, so reproduce `(c-0.18)*1.055+0.18` and split-tone offsets in a small Full Screen Pass before tonemapping rather than approximating with a different pivot.
- **Vignette:** Intensity **0.31**, Smoothness **0.56**, elliptical Y scale **0.82**; use custom formula above for exact parity.
- **Film Grain:** custom hash amplitude **0.018** before output transform.
- **Chromatic Aberration / glitch:** Full Screen Pass with exact `0.0007 + 0.006 Static + 0.003 Damage` UV offset and tear formula.
- **Anti-aliasing:** Cinema camera MSAA **4×**, FXAA off; Performance MSAA off + FXAA.

---

## 7. Unreal Engine 5 exact material / post setup

Target: UE 5.4+, deferred renderer, Lumen optional for native high preset, centimetres (`1 m = 100 uu`).

### `M_HazbinCel` node graph

Material domain **Surface**, Blend Mode **Opaque**, Shading Model **Unlit**, Two Sided **Off**. Unlit avoids PBR specular destroying illustrated faces.

1. `VertexNormalWS` → `Normalize` (**N**). For world normal after skin/morph, UE’s vertex-interpolated `VertexNormalWS` is appropriate; use `PixelNormalWS` if normal maps are intentionally supported.
2. `CameraPositionWS - WorldPosition` → `Normalize` (**V**).
3. Convert the web Y-up light vector to UE Z-up: `VectorParameter KeyDir = (-0.42,0.38,0.82)` → `Normalize` (**L**).
4. `DotProduct(N,L) * 0.5 + 0.5` → two `SmoothStep` nodes (`Min/Max = 0.365/0.377`, `0.685/0.697`).
5. `TextureSample(BaseMap, sRGB) * BaseColor` (**B**); `ShadowColor * Lerp(1,Texel,0.65)` (**S**); build bands with the same two `LinearInterpolate` chains.
6. Fill: `(N.z*0.5+0.5)*0.16 + Ambient` because UE is **Z-up** after import. Multiply by albedo. (If vectors are transformed into a Y-up shader space, retain N.y; never mix axes accidentally.)
7. `Fresnel` is smooth and has its own exponent; do **not** substitute it directly. Compute `1 - saturate(dot(N,V))` → `SmoothStep(0.63,0.68)`.
8. Add the hard `H = normalize(L+V)` specular band, rim, emissive, flash, and fog formulas above. Connect final linear color to **Emissive Color**.
9. Use a **Material Parameter Collection** `MPC_Hazbin`: `Time`, `FogColor`, `FogDensity`, `KeyDirection`, `GlobalDemonPulse`. Per-character **Dynamic Material Instance** scalars: `Flash`, `Demon`, `RimStrength`, `EmissiveStrength`.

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

- **Bloom:** Method **Standard**, Intensity **0.62** (Performance **0.42**), Threshold **0.92**; use a Bloom convolution/custom 5-mip pass for exact UnrealBloomPass shape if strict parity is required.
- **Exposure:** Metering **Manual**, Exposure Compensation chosen so scene equivalent matches web exposure **1.06** (validate with a gray card; UE’s physical exposure calibration differs from Three).
- **Color Grading:** Global Saturation `(1.10,1.10,1.10,1)`; use a **Post Process Material** before tonemapping (`Blendable Location = Before Tonemapping`) for pivot-0.18 contrast and the exact shadow/highlight RGB offsets.
- **Vignette:** Intensity **0.31** as a starting match; exact elliptical `smoothstep(0.78,0.22,...)` lives in the PP material.
- **Film Grain / Chromatic Aberration / glitch tear:** PP material formulas above, driven by MPC `HitStatic` and `Damage`.
- **AA:** Cinema TSR (native quality) or MSAA **4×** on Forward VR/preview; Performance FXAA. Disable camera motion blur for clean ink and responsive combat.
- **Fog:** Exponential Height Fog, Fog Inscattering Color `#270916`, Fog Density **0.0048** after unit/art calibration, Fog Height Falloff **0.12**, Start Distance **0**. For native volumetric preset: Volumetric Fog on, Scattering Distribution **0.35**, View Distance **45,000 uu**, crimson local volumes per district; street/Heaven cones become Niagara translucent beams with a **1.5 m** depth fade or spotlight volumetric scattering intensity **1.8**.
