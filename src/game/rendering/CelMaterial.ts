import {
  BackSide,
  Color,
  DataTexture,
  MeshDepthMaterial,
  RGBADepthPacking,
  RGBAFormat,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  UnsignedByteType,
  Vector2,
  Vector3,
  type IUniform,
  type Texture,
} from 'three';

export type CharacterSurface = 'skin' | 'hair' | 'fabric' | 'metal' | 'eye' | 'teeth' | 'mouth' | 'screen';

export interface CelMaterialOptions {
  color: string;
  shadow?: string;
  rim?: string;
  emissive?: string;
  emissiveStrength?: number;
  rimStrength?: number;
  ambient?: number;
  specular?: number;
  roughness?: number;
  subsurface?: number;
  gradient?: number;
  surface?: CharacterSurface;
  map?: Texture | null;
  emissiveMap?: Texture | null;
  faceAttributes?: boolean;
  metallic?: number;
  clearcoat?: number;
  sheen?: number;
}

interface SurfaceProfile {
  roughness: number;
  specular: number;
  subsurface: number;
  gradient: number;
  rim: number;
  metallic: number;
  clearcoat: number;
  sheen: number;
}

/** Film-style stylized PBR presets. Fabric stays strictly inside 0.55–0.75. */
export const SURFACE_PROFILES: Record<CharacterSurface, SurfaceProfile> = {
  skin: { roughness: 0.62, specular: 0.28, subsurface: 0.32, gradient: 0.08, rim: 0.70, metallic: 0, clearcoat: 0, sheen: 0 },
  hair: { roughness: 0.58, specular: 0.22, subsurface: 0.12, gradient: 0.24, rim: 0.68, metallic: 0, clearcoat: 0, sheen: 0.34 },
  fabric: { roughness: 0.65, specular: 0.18, subsurface: 0.018, gradient: 0.13, rim: 0.68, metallic: 0, clearcoat: 0, sheen: 0.72 },
  metal: { roughness: 0.25, specular: 0.90, subsurface: 0, gradient: 0.04, rim: 0.74, metallic: 0.9, clearcoat: 0.15, sheen: 0 },
  eye: { roughness: 0.24, specular: 0.38, subsurface: 0, gradient: 0, rim: 0.18, metallic: 0, clearcoat: 0.45, sheen: 0 },
  teeth: { roughness: 0.36, specular: 0.30, subsurface: 0.08, gradient: 0.04, rim: 0.28, metallic: 0, clearcoat: 0.18, sheen: 0 },
  mouth: { roughness: 0.88, specular: 0.04, subsurface: 0, gradient: 0.12, rim: 0.05, metallic: 0, clearcoat: 0, sheen: 0 },
  screen: { roughness: 0.20, specular: 0.44, subsurface: 0, gradient: 0, rim: 1.05, metallic: 0.15, clearcoat: 1.0, sheen: 0 },
};

const WHITE_TEXTURE = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat, UnsignedByteType);
WHITE_TEXTURE.needsUpdate = true;

const celMaterials = new Set<CelMaterial>();
const outlineMaterials = new Set<OutlineMaterial>();
const stageKey = new Color('#ffd6c2');
const stageFill = new Color('#74365f');
const stageRim = new Color('#ff365f');
const keyDirection = new Vector3(-0.56, 0.72, 0.42).normalize();
let stageBoost = 1;

const bendFunctions = /* glsl */ `
  uniform float uBendPivot;
  uniform float uBendWidth;
  uniform vec3 uBendRotation;
  mat3 rigEuler(vec3 angle) {
    float cx = cos(angle.x), sx = sin(angle.x);
    float cy = cos(angle.y), sy = sin(angle.y);
    float cz = cos(angle.z), sz = sin(angle.z);
    mat3 rx = mat3(1.0,0.0,0.0, 0.0,cx,sx, 0.0,-sx,cx);
    mat3 ry = mat3(cy,0.0,-sy, 0.0,1.0,0.0, sy,0.0,cy);
    mat3 rz = mat3(cz,sz,0.0, -sz,cz,0.0, 0.0,0.0,1.0);
    return rx * ry * rz;
  }
  float rigBendWeight(float y) {
    if (uBendWidth <= 0.0001) return 0.0;
    return 1.0 - smoothstep(uBendPivot - uBendWidth, uBendPivot + uBendWidth, y);
  }
  vec3 rigBendPosition(vec3 point, float weight) {
    if (weight <= 0.0001 || uBendWidth <= 0.0001) return point;
    vec3 offset = point - vec3(0.0, uBendPivot, 0.0);
    return rigEuler(uBendRotation * weight) * offset + vec3(0.0, uBendPivot, 0.0);
  }
`;

const vertexShader = /* glsl */ `
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>
  #include <shadowmap_pars_vertex>
  ${bendFunctions}

  attribute float aCavity;
  varying vec2 vUv;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying vec3 vViewNormal;
  varying vec3 vViewPosition;
  varying vec3 vLocalPosition;
  varying float vPaintedY;
  varying float vCavity;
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
    vCavity = aCavity;
    vPaintedY = clamp((position.y - uGradientRange.x) / max(0.0001, uGradientRange.y - uGradientRange.x), 0.0, 1.0);
    vec3 transformed = vec3(position);
    vec3 objectNormal = vec3(normal);
    #include <morphinstance_vertex>
    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>

    float bendWeight = rigBendWeight(transformed.y);
    mat3 bendMatrix = rigEuler(uBendRotation * bendWeight);
    transformed = rigBendPosition(transformed, bendWeight);
    objectNormal = normalize(bendMatrix * objectNormal);

    vec3 transformedNormal = normalize(normalMatrix * objectNormal);
    vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
    #include <shadowmap_vertex>
    vec4 viewPosition = viewMatrix * worldPosition;
    vec3 scaleSq = vec3(
      dot(modelMatrix[0].xyz, modelMatrix[0].xyz),
      dot(modelMatrix[1].xyz, modelMatrix[1].xyz),
      dot(modelMatrix[2].xyz, modelMatrix[2].xyz)
    );
    vWorldNormal = normalize(mat3(modelMatrix) * (objectNormal / max(scaleSq, vec3(0.0001))));
    vViewNormal = transformedNormal;
    vViewPosition = viewPosition.xyz;
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const fragmentShader = /* glsl */ `
  #include <common>
  #include <packing>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  #include <shadowmask_pars_fragment>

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
  uniform float uMetallic;
  uniform float uClearcoat;
  uniform float uSheen;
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
  varying float vCavity;
  #ifdef USE_COLOR
    varying vec3 vCharacterColor;
  #endif
  #ifdef USE_FACE_ATTRIBUTES
    varying vec4 vFaceSurface;
    varying vec4 vFaceEmission;
  #endif

  float D_GGX(float dotNH, float roughness) {
    float alpha = roughness * roughness;
    float a2 = alpha * alpha;
    float denom = dotNH * dotNH * (a2 - 1.0) + 1.0;
    return a2 / max(0.0001, PI * denom * denom);
  }
  float V_Smith(float dotNV, float dotNL, float roughness) {
    float a2 = pow(roughness * roughness, 2.0);
    float gv = dotNL * sqrt(a2 + (1.0 - a2) * dotNV * dotNV);
    float gl = dotNV * sqrt(a2 + (1.0 - a2) * dotNL * dotNL);
    return 0.5 / max(0.0001, gv + gl);
  }
  vec3 fresnel(vec3 f0, float dotVH) {
    return f0 + (1.0 - f0) * pow(1.0 - clamp(dotVH, 0.0, 1.0), 5.0);
  }
  vec3 ggxLobe(vec3 N, vec3 V, vec3 L, float roughness, vec3 f0) {
    vec3 H = normalize(V + L);
    float dotNL = max(dot(N, L), 0.0);
    float dotNV = max(dot(N, V), 0.001);
    float spec = D_GGX(max(dot(N, H), 0.0), roughness) * V_Smith(dotNV, dotNL, roughness);
    return fresnel(f0, max(dot(V, H), 0.0)) * spec * dotNL;
  }
  vec3 studioEnvironment(vec3 reflection, vec3 tint) {
    float horizon = pow(1.0 - abs(reflection.y), 3.0);
    float softbox = pow(max(dot(reflection, normalize(vec3(-0.55, 0.68, 0.48))), 0.0), 18.0);
    float strip = pow(max(dot(reflection, normalize(vec3(0.72, 0.22, -0.65))), 0.0), 28.0);
    vec3 env = mix(vec3(0.055, 0.022, 0.065), vec3(0.32, 0.16, 0.23), reflection.y * 0.5 + 0.5);
    env += vec3(0.25, 0.12, 0.18) * horizon + vec3(2.8, 2.25, 1.65) * softbox + uStageRim * strip * 1.8;
    return env * tint;
  }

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
    float shadowMask = getShadowMask();
    float ao = clamp(1.0 - vCavity, 0.24, 1.0);

    vec3 texel = texture2D(uBaseMap, vUv).rgb;
    float vertical = smoothstep(0.0, 1.0, vPaintedY);
    float paintedGradient = mix(0.74, 1.06, vertical);
    float foldAO = 1.0 - 0.08 * (1.0 - abs(N.y)) * (1.0 - vertical);
    vec3 vertexAlbedo = vec3(1.0);
    float roughness = uRoughness;
    float specular = uSpecular;
    float subsurface = uSubsurface;
    float rimStrength = uRimStrength;
    float metallic = uMetallic;
    float clearcoat = uClearcoat;
    float sheen = uSheen;
    vec3 emission = uEmissive * texture2D(uEmissiveMap, vUv).rgb * uEmissiveStrength;
    #ifdef USE_COLOR
      vertexAlbedo = vCharacterColor;
    #endif
    #ifdef USE_FACE_ATTRIBUTES
      roughness = vFaceSurface.x;
      specular = vFaceSurface.y;
      subsurface = vFaceSurface.z;
      rimStrength = vFaceSurface.w;
      metallic = roughness <= 0.251 && specular > 0.80 ? 0.9 : 0.0;
      clearcoat = specular > 0.55 && metallic < 0.5 ? 1.0 : (metallic > 0.5 ? 0.15 : 0.0);
      sheen = roughness >= 0.55 && roughness <= 0.75 && subsurface < 0.10 ? 0.55 : 0.0;
      emission = vFaceEmission.rgb * vFaceEmission.a;
    #endif
    if (sheen > 0.2) {
      float weave = sin(vUv.x * 780.0) * sin(vUv.y * 640.0) * 0.022;
      float nap = sin(dot(vLocalPosition.xy, vec2(19.0, 13.0))) * 0.026;
      roughness = clamp(roughness + weave + nap, 0.55, 0.75);
    }
    roughness = clamp(roughness, 0.055, 1.0);
    vec3 baseColor = uBaseColor * vertexAlbedo * texel * mix(1.0, paintedGradient * foldAO, uGradient);
    vec3 shadowColor = uShadowColor * vertexAlbedo * mix(vec3(1.0), texel, 0.78);

    // Wrapped film diffuse retains graphic appeal; the shadow-mapped key supplies real form shadows.
    float dotNL = dot(N, L);
    float wrapped = clamp((dotNL + 0.24) / 1.24, 0.0, 1.0);
    float diffuse = smoothstep(0.02, 0.98, wrapped) * mix(0.12, 1.0, shadowMask);
    float skyFill = N.y * 0.5 + 0.5;
    vec3 albedo = mix(shadowColor, baseColor, 0.20 + diffuse * 0.80);
    vec3 color = albedo * (uAmbient * 0.56 + skyFill * 0.13) * ao;
    color += baseColor * uStageKey * diffuse * 0.34 * uStageBoost * mix(0.48, 1.0, ao) * (1.0 - metallic * 0.88);

    vec3 fillDirection = normalize(vec3(-0.72, 0.12, 0.48));
    float fill = pow(clamp(dot(Nv, fillDirection) * 0.5 + 0.5, 0.0, 1.0), 2.0);
    color += baseColor * uStageFill * fill * 0.16 * uStageBoost * ao * (1.0 - metallic * 0.85);

    // Principled conductor/dielectric GGX response and clearcoat 1.0 corneal lobe.
    vec3 f0 = mix(vec3(0.04) * (0.65 + specular * 0.85), baseColor, metallic);
    vec3 pbrSpec = ggxLobe(N, V, L, roughness, f0) * uStageKey * (2.1 + specular * 1.8) * shadowMask;
    float hairFiber = step(0.20, sheen) * step(0.08, subsurface);
    vec3 fiberTint = clamp(baseColor * 1.45 + vec3(0.075), 0.0, 1.0);
    color += pbrSpec * mix(vec3(1.0), fiberTint, hairFiber * 0.82);
    if (metallic > 0.01) {
      vec3 reflected = reflect(-V, N);
      vec3 envF = fresnel(baseColor, max(dot(N, V), 0.0));
      color += studioEnvironment(reflected, envF) * metallic * mix(0.44, 1.0, 1.0 - roughness) * mix(0.55, 1.0, ao);
    }
    if (clearcoat > 0.01) {
      vec3 coat = ggxLobe(N, V, L, 0.055, vec3(0.04)) * vec3(5.2) * clearcoat * mix(0.35, 1.0, shadowMask);
      float coatFresnel = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
      color = color * (1.0 - coatFresnel * clearcoat * 0.18) + coat;
    }

    // High-intensity rear crimson/magenta rim plus a camera-readable silhouette lobe.
    float ndv = max(dot(Nv, Vv), 0.0);
    float fresnelEdge = pow(1.0 - ndv, 2.35);
    vec3 rearDirection = normalize(vec3(-L.x * 0.85 + 0.25, 0.32, -L.z));
    float rearRim = pow(clamp(dot(N, rearDirection) * 0.5 + 0.5, 0.0, 1.0), 3.0);
    float leftEdge = smoothstep(-0.15, 0.82, dot(Nv, normalize(vec3(-0.86, 0.34, 0.22))));
    float rightEdge = smoothstep(-0.15, 0.82, dot(Nv, normalize(vec3(0.82, 0.28, 0.26))));
    float demonPulse = uDemon * (0.24 + 0.10 * sin(uTime * 8.0));
    vec3 rimLight = mix(uRimColor, uStageRim, 0.58) * (0.32 + rearRim * 1.10 + leftEdge * 0.50);
    rimLight += mix(uStageRim, uStageFill, 0.32) * rightEdge * 0.52;
    color += rimLight * fresnelEdge * (rimStrength + demonPulse * min(rimStrength, 1.0)) * uStageBoost * mix(0.70, 1.0, ao);

    // Velvet/wool micro-sheen: soft grazing nap, never a hard plastic specular band.
    if (sheen > 0.01) {
      float velvet = pow(1.0 - ndv, 3.2) * (0.35 + 0.65 * max(dotNL * 0.5 + 0.5, 0.0));
      color += mix(baseColor, vec3(1.0, 0.72, 0.78), 0.34) * velvet * sheen * 0.16 * ao;
    }

    // Warm subsurface transmission through ears, nostrils, fingertips and hair tips.
    float transmission = pow(clamp(dot(V, -(L + N * 0.16)) * 0.5 + 0.5, 0.0, 1.0), 3.5);
    float thinEdge = pow(1.0 - ndv, 1.65) * (0.50 + 0.50 * abs(vLocalPosition.y));
    vec3 scatterTint = mix(vec3(1.0, 0.30, 0.20), baseColor, 0.44);
    color += scatterTint * subsurface * (transmission * 0.24 + thinEdge * 0.20) * (0.42 + diffuse * 0.58);

    if (uScreen > 0.5) {
      float scan = 0.94 + 0.06 * sin(vUv.y * 690.0 + uTime * 9.0);
      float roll = exp(-pow(fract(vUv.y - uTime * 0.075) - 0.5, 2.0) * 160.0);
      vec2 screenUV = vUv - 0.5;
      float glassVignette = 1.0 - dot(screenUV, screenUV) * 0.72;
      vec3 edgeGlow = mix(vec3(0.12, 1.15, 1.55), vec3(1.25, 0.08, 0.72), vUv.x);
      color = color * scan * glassVignette + emission * scan;
      color += edgeGlow * (fresnelEdge * 0.72 + roll * 0.055);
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
  ${bendFunctions}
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
    float bendWeight = rigBendWeight(transformed.y);
    transformed = rigBendPosition(transformed, bendWeight);
    objectNormal = normalize(rigEuler(uBendRotation * bendWeight) * objectNormal);
    vec4 clipPosition = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
    vec3 viewNormal = normalize(normalMatrix * objectNormal);
    vec2 projectedNormal = (projectionMatrix * vec4(viewNormal, 0.0)).xy;
    projectedNormal = normalize(projectedNormal + vec2(0.00001));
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

export class CelMaterial extends ShaderMaterial {
  declare uniforms: Record<string, IUniform>;
  readonly surface: CharacterSurface;
  private readonly sourceOptions: CelMaterialOptions;

  constructor(options: CelMaterialOptions) {
    const surface = options.surface ?? 'fabric';
    const profile = SURFACE_PROFILES[surface];
    const base = new Color(options.color);
    const luminance = base.r * 0.2126 + base.g * 0.7152 + base.b * 0.0722;
    const shadowTint = new Color('#321630').multiplyScalar(Math.min(1, luminance * 2.5));
    const shadow = options.shadow ? new Color(options.shadow) : base.clone().multiplyScalar(0.48).lerp(shadowTint, 0.32);
    const customUniforms: Record<string, IUniform> = {
      uBaseColor: { value: base }, uShadowColor: { value: shadow },
      uRimColor: { value: new Color(options.rim ?? '#ff5f87') },
      uEmissive: { value: new Color(options.emissive ?? '#000000') },
      uBaseMap: { value: options.map ?? WHITE_TEXTURE }, uEmissiveMap: { value: options.emissiveMap ?? WHITE_TEXTURE },
      uLightDirection: { value: keyDirection.clone() },
      uFogColor: { value: new Color('#270916') },
      uStageKey: { value: stageKey.clone() }, uStageFill: { value: stageFill.clone() }, uStageRim: { value: stageRim.clone() },
      uStageBoost: { value: stageBoost }, uFogDensity: { value: 0.0048 },
      uEmissiveStrength: { value: options.emissiveStrength ?? 0 },
      uRimStrength: { value: options.rimStrength ?? profile.rim }, uAmbient: { value: options.ambient ?? 0.88 },
      uSpecular: { value: options.specular ?? profile.specular }, uRoughness: { value: options.roughness ?? profile.roughness },
      uSubsurface: { value: options.subsurface ?? profile.subsurface }, uGradient: { value: options.gradient ?? profile.gradient },
      uMetallic: { value: options.metallic ?? profile.metallic }, uClearcoat: { value: options.clearcoat ?? profile.clearcoat },
      uSheen: { value: options.sheen ?? profile.sheen },
      uGradientRange: { value: new Vector2(-0.42, 0.72) }, uScreen: { value: surface === 'screen' ? 1 : 0 },
      uFlash: { value: 0 }, uDemon: { value: 0 }, uTime: { value: 0 },
      uBendPivot: { value: 0 }, uBendWidth: { value: 0 }, uBendRotation: { value: new Vector3() },
    };
    super({ vertexShader, fragmentShader, uniforms: { ...UniformsUtils.clone(UniformsLib.lights), ...customUniforms }, lights: true });
    this.surface = surface;
    this.sourceOptions = { ...options };
    if (options.faceAttributes) {
      this.vertexColors = true;
      this.defines = { ...(this.defines ?? {}), USE_FACE_ATTRIBUTES: '' };
    }
    this.toneMapped = false;
    celMaterials.add(this);
  }

  /** Independent bend uniforms while retaining textures, paint and stage-light registration. */
  fork(): CelMaterial {
    const material = new CelMaterial({ ...this.sourceOptions });
    material.defines = { ...(this.defines ?? {}) };
    material.vertexColors = this.vertexColors;
    material.side = this.side;
    for (const [name, uniform] of Object.entries(this.uniforms)) {
      if (!name.startsWith('u') || !material.uniforms[name]) continue;
      const value = uniform.value;
      // Textures are shared GPU resources owned/disposed by CharacterRig; cloning them here
      // both breaks registered UV scrolling and leaks one texture per soft-joint fork.
      material.uniforms[name].value = value?.isTexture === true
        ? value
        : value && typeof value.clone === 'function' ? value.clone() : value;
    }
    material.uniforms.uBendWidth.value = 0;
    material.uniforms.uBendRotation.value.set(0, 0, 0);
    return material;
  }

  setFlash(value: number): void { this.uniforms.uFlash.value = value; }
  setDemon(value: number): void { this.uniforms.uDemon.value = value; }

  override dispose(): void {
    celMaterials.delete(this);
    super.dispose();
  }
}

export function createCharacterDepthMaterial(source: CelMaterial): MeshDepthMaterial {
  const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.uBendPivot = source.uniforms.uBendPivot;
    shader.uniforms.uBendWidth = source.uniforms.uBendWidth;
    shader.uniforms.uBendRotation = source.uniforms.uBendRotation;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${bendFunctions}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = rigBendPosition(transformed, rigBendWeight(transformed.y));');
  };
  depth.customProgramCacheKey = () => 'character-continuous-soft-joint-v1';
  return depth;
}

export class OutlineMaterial extends ShaderMaterial {
  declare uniforms: Record<string, IUniform>;
  constructor(thickness = 1, inkMask: Texture | null = null) {
    super({
      vertexShader: outlineVertexShader,
      fragmentShader: outlineFragmentShader,
      uniforms: {
        uThickness: { value: thickness * 0.55 }, uResolution: { value: new Vector2(1920, 1080) },
        uInkColor: { value: new Color('#1b0c18') }, uInkMask: { value: inkMask ?? WHITE_TEXTURE },
        uBendPivot: { value: 0 }, uBendWidth: { value: 0 }, uBendRotation: { value: new Vector3() },
      },
      side: BackSide,
    });
    this.toneMapped = false;
    outlineMaterials.add(this);
  }
  override dispose(): void { outlineMaterials.delete(this); super.dispose(); }
}

export function setCharacterStageLighting(key: Color, fill: Color, rim: Color, boost: number): void {
  const settled = Math.abs(stageKey.r - key.r) + Math.abs(stageKey.g - key.g) + Math.abs(stageKey.b - key.b) < 0.0005
    && Math.abs(stageFill.r - fill.r) + Math.abs(stageFill.g - fill.g) + Math.abs(stageFill.b - fill.b) < 0.0005
    && Math.abs(stageRim.r - rim.r) + Math.abs(stageRim.g - rim.g) + Math.abs(stageRim.b - rim.b) < 0.0005
    && Math.abs(stageBoost - boost) < 0.0005;
  if (settled) return;
  stageKey.copy(key); stageFill.copy(fill); stageRim.copy(rim); stageBoost = boost;
  for (const material of celMaterials) {
    material.uniforms.uStageKey.value.copy(key); material.uniforms.uStageFill.value.copy(fill);
    material.uniforms.uStageRim.value.copy(rim); material.uniforms.uStageBoost.value = boost;
  }
}

export function setCharacterKeyDirection(direction: Vector3): void {
  const lengthSq = direction.lengthSq();
  if (lengthSq < 0.0001) return;
  const invLength = 1 / Math.sqrt(lengthSq);
  const dx = direction.x * invLength - keyDirection.x;
  const dy = direction.y * invLength - keyDirection.y;
  const dz = direction.z * invLength - keyDirection.z;
  if (dx * dx + dy * dy + dz * dz < 0.0000002) return;
  keyDirection.set(direction.x * invLength, direction.y * invLength, direction.z * invLength);
  for (const material of celMaterials) material.uniforms.uLightDirection.value.copy(keyDirection);
}

export function updateCelRendering(time: number, width: number, height: number, fogColor: Color, fogDensity: number): void {
  for (const material of celMaterials) {
    material.uniforms.uTime.value = time;
    material.uniforms.uFogColor.value.copy(fogColor);
    material.uniforms.uFogDensity.value = fogDensity;
  }
  for (const material of outlineMaterials) material.uniforms.uResolution.value.set(width, height);
}
