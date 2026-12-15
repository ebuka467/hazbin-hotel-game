import {
  BackSide,
  Color,
  DataTexture,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
  type IUniform,
  type Texture,
} from 'three';

export type CharacterSurface = 'skin' | 'hair' | 'fabric' | 'metal' | 'eye' | 'teeth' | 'screen';

export interface CelMaterialOptions {
  color: string;
  shadow?: string;
  rim?: string;
  emissive?: string;
  emissiveStrength?: number;
  rimStrength?: number;
  ambient?: number;
  /** Satin highlight intensity. Defaults to 0.15 for skin/fabric. */
  specular?: number;
  /** Principled-style perceptual roughness; default 0.70. */
  roughness?: number;
  /** Warm transmitted light at thin skin/hair edges. */
  subsurface?: number;
  /** Strength of the clean airbrushed root/fold vertical gradient. */
  gradient?: number;
  /** Surface response preset used by procedural and imported rigs. */
  surface?: CharacterSurface;
  /** Optional sRGB albedo texture for imported models; multiplied by base color. */
  map?: Texture | null;
  /** Optional sRGB emissive texture; multiplied by emissive color and strength. */
  emissiveMap?: Texture | null;
  /** Per-vertex albedo, surface response and emission for a single-mesh facial rig. */
  faceAttributes?: boolean;
}

interface SurfaceProfile {
  roughness: number;
  specular: number;
  subsurface: number;
  gradient: number;
  rim: number;
}

export const SURFACE_PROFILES: Record<CharacterSurface, SurfaceProfile> = {
  skin: { roughness: 0.70, specular: 0.15, subsurface: 0.24, gradient: 0.10, rim: 0.72 },
  hair: { roughness: 0.68, specular: 0.18, subsurface: 0.34, gradient: 0.30, rim: 0.88 },
  fabric: { roughness: 0.74, specular: 0.12, subsurface: 0.025, gradient: 0.16, rim: 0.72 },
  metal: { roughness: 0.42, specular: 0.38, subsurface: 0, gradient: 0.08, rim: 0.82 },
  eye: { roughness: 0.18, specular: 0.72, subsurface: 0, gradient: 0, rim: 0.25 },
  teeth: { roughness: 0.40, specular: 0.28, subsurface: 0.06, gradient: 0.05, rim: 0.32 },
  screen: { roughness: 0.26, specular: 0.34, subsurface: 0, gradient: 0, rim: 1.1 },
};

// A shared white texture keeps one shader program valid for mapped and unmapped meshes.
const WHITE_TEXTURE = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat, UnsignedByteType);
WHITE_TEXTURE.needsUpdate = true;

const celMaterials = new Set<CelMaterial>();
const outlineMaterials = new Set<OutlineMaterial>();
const stageKey = new Color('#ffd6c2');
const stageFill = new Color('#74365f');
const stageRim = new Color('#ff365f');
let stageBoost = 1;

const vertexShader = /* glsl */ `
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>

  varying vec2 vUv;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying vec3 vViewNormal;
  varying vec3 vViewPosition;
  varying vec3 vLocalPosition;
  varying float vPaintedY;
  uniform vec2 uGradientRange;
  #ifdef USE_COLOR
    varying vec3 vCharacterColor;
  #endif
  #ifdef USE_FACE_ATTRIBUTES
    attribute vec4 aFaceSurface;
    attribute vec4 aFaceEmission;
    varying vec4 vFaceSurface;
    varying vec4 vFaceEmission;
  #endif

  void main() {
    #ifdef USE_COLOR
      vCharacterColor = color;
    #endif
    #ifdef USE_FACE_ATTRIBUTES
      vFaceSurface = aFaceSurface;
      vFaceEmission = aFaceEmission;
    #endif
    vUv = uv;
    vLocalPosition = position;
    vPaintedY = clamp((position.y - uGradientRange.x) / max(0.0001, uGradientRange.y - uGradientRange.x), 0.0, 1.0);
    vec3 transformed = vec3(position);
    vec3 objectNormal = vec3(normal);
    #include <morphinstance_vertex>
    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>

    vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
    vec4 viewPosition = viewMatrix * worldPosition;
    vec3 scaleSq = vec3(
      dot(modelMatrix[0].xyz, modelMatrix[0].xyz),
      dot(modelMatrix[1].xyz, modelMatrix[1].xyz),
      dot(modelMatrix[2].xyz, modelMatrix[2].xyz)
    );
    vWorldNormal = normalize(mat3(modelMatrix) * (objectNormal / max(scaleSq, vec3(0.0001))));
    vViewNormal = normalize(normalMatrix * objectNormal);
    vViewPosition = viewPosition.xyz;
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uShadowColor;
  uniform vec3 uRimColor;
  uniform vec3 uEmissive;
  uniform sampler2D uBaseMap;
  uniform sampler2D uEmissiveMap;
  uniform vec3 uLightDirection;
  uniform vec3 uFogColor;
  uniform vec3 uStageKey;
  uniform vec3 uStageFill;
  uniform vec3 uStageRim;
  uniform float uStageBoost;
  uniform float uFogDensity;
  uniform float uEmissiveStrength;
  uniform float uRimStrength;
  uniform float uAmbient;
  uniform float uSpecular;
  uniform float uRoughness;
  uniform float uSubsurface;
  uniform float uGradient;
  uniform float uScreen;
  uniform float uFlash;
  uniform float uDemon;
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying vec3 vViewNormal;
  varying vec3 vViewPosition;
  varying vec3 vLocalPosition;
  varying float vPaintedY;
  #ifdef USE_COLOR
    varying vec3 vCharacterColor;
  #endif
  #ifdef USE_FACE_ATTRIBUTES
    varying vec4 vFaceSurface;
    varying vec4 vFaceEmission;
  #endif

  void main() {
    if (uScreen > 0.5) {
      vec2 p = abs(vUv - 0.5) * 2.0;
      float corner = length(max(p - vec2(0.88, 0.82), vec2(0.0))) - 0.12;
      if (corner > 0.0) discard;
    }

    vec3 N = normalize(vWorldNormal);
    vec3 Nv = normalize(vViewNormal);
    #ifdef DOUBLE_SIDED
      if (!gl_FrontFacing) { N = -N; Nv = -Nv; }
    #endif
    vec3 V = normalize(cameraPosition - vWorldPosition);
    vec3 Vv = normalize(-vViewPosition);
    vec3 L = normalize(uLightDirection);

    vec3 texel = texture2D(uBaseMap, vUv).rgb;
    float vertical = smoothstep(0.0, 1.0, vPaintedY);
    float paintedGradient = mix(0.70, 1.08, vertical);
    float foldAO = 1.0 - 0.10 * (1.0 - abs(N.y)) * (1.0 - vertical);
    vec3 vertexAlbedo = vec3(1.0);
    float roughness = uRoughness;
    float specular = uSpecular;
    float subsurface = uSubsurface;
    float rimStrength = uRimStrength;
    vec3 emission = uEmissive * texture2D(uEmissiveMap, vUv).rgb * uEmissiveStrength;
    #ifdef USE_COLOR
      vertexAlbedo = vCharacterColor;
    #endif
    #ifdef USE_FACE_ATTRIBUTES
      roughness = vFaceSurface.x;
      specular = vFaceSurface.y;
      subsurface = vFaceSurface.z;
      rimStrength = vFaceSurface.w;
      emission = vFaceEmission.rgb * vFaceEmission.a;
    #endif
    vec3 baseColor = uBaseColor * vertexAlbedo * texel * mix(1.0, paintedGradient * foldAO, uGradient);
    vec3 shadowColor = uShadowColor * vertexAlbedo * mix(vec3(1.0), texel, 0.78);

    // Smooth wrapped diffuse: satin cartoon volume, never stepped cel bands.
    float wrapped = clamp((dot(N, L) + 0.34) / 1.34, 0.0, 1.0);
    float diffuse = smoothstep(0.02, 0.96, wrapped);
    float skyFill = N.y * 0.5 + 0.5;
    vec3 albedo = mix(shadowColor, baseColor, 0.22 + diffuse * 0.78);
    vec3 color = albedo * (uAmbient * 0.72 + skyFill * 0.17);
    color += baseColor * uStageKey * diffuse * 0.30 * uStageBoost;

    // Cool theatrical fill preserves jaw, waist and needle-limb volume in shadow.
    vec3 fillDirection = normalize(vec3(-0.72, 0.12, 0.48));
    float fill = pow(clamp(dot(Nv, fillDirection) * 0.5 + 0.5, 0.0, 1.0), 2.0);
    color += baseColor * uStageFill * fill * 0.20 * uStageBoost;

    // Camera-relative three-point rim: two colored edge lobes carve the silhouette
    // from every orbit angle without attaching dozens of forward lights to crowds.
    float ndv = max(dot(Nv, Vv), 0.0);
    float fresnel = pow(1.0 - ndv, 2.15);
    float leftEdge = smoothstep(-0.15, 0.82, dot(Nv, normalize(vec3(-0.86, 0.34, 0.22))));
    float rightEdge = smoothstep(-0.15, 0.82, dot(Nv, normalize(vec3(0.82, 0.28, 0.26))));
    float demonPulse = uDemon * (0.24 + 0.10 * sin(uTime * 8.0));
    vec3 rimLight = mix(uRimColor, uStageRim, 0.52) * (0.42 + leftEdge * 0.85);
    rimLight += mix(uStageRim, uStageFill, 0.32) * rightEdge * 0.62;
    color += rimLight * fresnel * (rimStrength + demonPulse * min(rimStrength, 1.0)) * uStageBoost;

    // Soft subsurface bleed through pale skin and tapered crimson hair tips.
    float backLight = pow(clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0), 3.0);
    float thinEdge = pow(1.0 - ndv, 1.7) * (0.45 + 0.55 * abs(vLocalPosition.y));
    vec3 scatterTint = mix(vec3(1.0, 0.36, 0.28), baseColor, 0.48);
    color += scatterTint * subsurface * (backLight * 0.16 + thinEdge * 0.24) * (0.35 + diffuse * 0.65);

    // Broad roughness-controlled Blinn highlight; glossy only on eyes/CRT/metal.
    vec3 H = normalize(L + V);
    float shininess = mix(110.0, 14.0, clamp(roughness, 0.0, 1.0));
    float satinSpec = pow(max(dot(N, H), 0.0), shininess) * (0.30 + 0.70 * diffuse);
    color += mix(vec3(1.0, 0.88, 0.80), uStageKey, 0.25) * satinSpec * specular;
    if (uScreen > 0.5) {
      float scan = 0.94 + 0.06 * sin(vUv.y * 690.0 + uTime * 9.0);
      float roll = exp(-pow(fract(vUv.y - uTime * 0.075) - 0.5, 2.0) * 160.0);
      vec2 screenUV = vUv - 0.5;
      float glassVignette = 1.0 - dot(screenUV, screenUV) * 0.72;
      vec3 edgeGlow = mix(vec3(0.12, 1.15, 1.55), vec3(1.25, 0.08, 0.72), vUv.x);
      color = color * scan * glassVignette + emission * scan;
      color += edgeGlow * (fresnel * 0.72 + roll * 0.055);
    } else {
      color += emission;
    }
    color = mix(color, vec3(1.0, 0.88, 0.82), uFlash);

    float distanceToCamera = length(cameraPosition - vWorldPosition);
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * distanceToCamera * distanceToCamera);
    color = mix(color, uFogColor, clamp(fogFactor, 0.0, 0.90));
    gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
    #include <colorspace_fragment>
  }
`;

const outlineVertexShader = /* glsl */ `
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>

  uniform float uThickness;
  uniform vec2 uResolution;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 transformed = vec3(position);
    vec3 objectNormal = vec3(normal);
    #include <morphinstance_vertex>
    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>

    vec4 clipPosition = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
    vec3 viewNormal = normalize(normalMatrix * objectNormal);
    vec2 projectedNormal = (projectionMatrix * vec4(viewNormal, 0.0)).xy;
    projectedNormal = normalize(projectedNormal + vec2(0.00001));
    // Optional fine contour only; cinematic lighting, not heavy ink, defines form.
    clipPosition.xy += projectedNormal * (uThickness * 0.9 / uResolution) * clipPosition.w;
    gl_Position = clipPosition;
  }
`;

const outlineFragmentShader = /* glsl */ `
  uniform vec3 uInkColor;
  uniform sampler2D uInkMask;
  varying vec2 vUv;
  void main() {
    if (texture2D(uInkMask, vUv).r < 0.5) discard;
    gl_FragColor = vec4(uInkColor, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Backwards-compatible class name; the implementation is the cinematic satin shader. */
export class CelMaterial extends ShaderMaterial {
  declare uniforms: Record<string, IUniform>;
  readonly surface: CharacterSurface;

  constructor(options: CelMaterialOptions) {
    const surface = options.surface ?? 'fabric';
    const profile = SURFACE_PROFILES[surface];
    const base = new Color(options.color);
    const luminance = base.r * 0.2126 + base.g * 0.7152 + base.b * 0.0722;
    const shadowTint = new Color('#381a3b').multiplyScalar(Math.min(1, luminance * 2.5));
    const shadow = options.shadow
      ? new Color(options.shadow)
      : base.clone().multiplyScalar(0.52).lerp(shadowTint, 0.30);
    super({
      vertexShader,
      fragmentShader,
      uniforms: {
        uBaseColor: { value: base },
        uShadowColor: { value: shadow },
        uRimColor: { value: new Color(options.rim ?? '#ff5f87') },
        uEmissive: { value: new Color(options.emissive ?? '#000000') },
        uBaseMap: { value: options.map ?? WHITE_TEXTURE },
        uEmissiveMap: { value: options.emissiveMap ?? WHITE_TEXTURE },
        uLightDirection: { value: new Vector3(-0.42, 0.82, 0.38).normalize() },
        uFogColor: { value: new Color('#270916') },
        uStageKey: { value: stageKey.clone() },
        uStageFill: { value: stageFill.clone() },
        uStageRim: { value: stageRim.clone() },
        uStageBoost: { value: stageBoost },
        uFogDensity: { value: 0.0048 },
        uEmissiveStrength: { value: options.emissiveStrength ?? 0 },
        uRimStrength: { value: options.rimStrength ?? profile.rim },
        uAmbient: { value: options.ambient ?? 0.92 },
        uSpecular: { value: options.specular ?? profile.specular },
        uRoughness: { value: options.roughness ?? profile.roughness },
        uSubsurface: { value: options.subsurface ?? profile.subsurface },
        uGradient: { value: options.gradient ?? profile.gradient },
        uGradientRange: { value: new Vector2(-0.42, 0.72) },
        uScreen: { value: surface === 'screen' ? 1 : 0 },
        uFlash: { value: 0 },
        uDemon: { value: 0 },
        uTime: { value: 0 },
      },
    });
    this.surface = surface;
    if (options.faceAttributes) {
      this.vertexColors = true;
      this.defines = { ...(this.defines ?? {}), USE_FACE_ATTRIBUTES: '' };
    }
    this.toneMapped = false;
    celMaterials.add(this);
  }

  setFlash(value: number): void {
    this.uniforms.uFlash.value = value;
  }

  setDemon(value: number): void {
    this.uniforms.uDemon.value = value;
  }

  override dispose(): void {
    celMaterials.delete(this);
    super.dispose();
  }
}

export class OutlineMaterial extends ShaderMaterial {
  declare uniforms: Record<string, IUniform>;

  constructor(thickness = 1, inkMask: Texture | null = null) {
    super({
      vertexShader: outlineVertexShader,
      fragmentShader: outlineFragmentShader,
      uniforms: {
        uThickness: { value: thickness * 0.55 },
        uResolution: { value: new Vector2(1920, 1080) },
        uInkColor: { value: new Color('#1b0c18') },
        uInkMask: { value: inkMask ?? WHITE_TEXTURE },
      },
      side: BackSide,
    });
    this.toneMapped = false;
    outlineMaterials.add(this);
  }

  override dispose(): void {
    outlineMaterials.delete(this);
    super.dispose();
  }
}

export function setCharacterStageLighting(key: Color, fill: Color, rim: Color, boost: number): void {
  const settled = Math.abs(stageKey.r - key.r) + Math.abs(stageKey.g - key.g) + Math.abs(stageKey.b - key.b) < 0.0005
    && Math.abs(stageFill.r - fill.r) + Math.abs(stageFill.g - fill.g) + Math.abs(stageFill.b - fill.b) < 0.0005
    && Math.abs(stageRim.r - rim.r) + Math.abs(stageRim.g - rim.g) + Math.abs(stageRim.b - rim.b) < 0.0005
    && Math.abs(stageBoost - boost) < 0.0005;
  if (settled) return;
  stageKey.copy(key);
  stageFill.copy(fill);
  stageRim.copy(rim);
  stageBoost = boost;
  for (const material of celMaterials) {
    material.uniforms.uStageKey.value.copy(key);
    material.uniforms.uStageFill.value.copy(fill);
    material.uniforms.uStageRim.value.copy(rim);
    material.uniforms.uStageBoost.value = boost;
  }
}

export function updateCelRendering(
  time: number,
  width: number,
  height: number,
  fogColor: Color,
  fogDensity: number,
): void {
  for (const material of celMaterials) {
    material.uniforms.uTime.value = time;
    material.uniforms.uFogColor.value.copy(fogColor);
    material.uniforms.uFogDensity.value = fogDensity;
  }
  for (const material of outlineMaterials) material.uniforms.uResolution.value.set(width, height);
}
