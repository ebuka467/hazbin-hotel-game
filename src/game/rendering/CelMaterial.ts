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

export interface CelMaterialOptions {
  color: string;
  shadow?: string;
  rim?: string;
  emissive?: string;
  emissiveStrength?: number;
  rimStrength?: number;
  ambient?: number;
  /** Hard illustrated highlight lobe; keep low for cloth, raise for metal/skin. */
  specular?: number;
  /** Optional sRGB albedo texture for imported models; multiplied by base color. */
  map?: Texture | null;
  /** Optional sRGB emissive texture; multiplied by emissive color and strength. */
  emissiveMap?: Texture | null;
}

// A shared white texture keeps the same shader program valid for mapped and unmapped meshes.
const WHITE_TEXTURE = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat, UnsignedByteType);
WHITE_TEXTURE.needsUpdate = true;

const celMaterials = new Set<CelMaterial>();
const outlineMaterials = new Set<OutlineMaterial>();

const vertexShader = /* glsl */ `
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>

  varying vec2 vUv;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec3 transformed = vec3(position);
    vec3 objectNormal = vec3(normal);
    // These no-op on procedural meshes and activate automatically for imported
    // SkinnedMesh / morph-target geometry through Three.js program defines.
    #include <morphinstance_vertex>
    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>

    vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
    vec3 scaleSq = vec3(
      dot(modelMatrix[0].xyz, modelMatrix[0].xyz),
      dot(modelMatrix[1].xyz, modelMatrix[1].xyz),
      dot(modelMatrix[2].xyz, modelMatrix[2].xyz)
    );
    vWorldNormal = normalize(mat3(modelMatrix) * (objectNormal / max(scaleSq, vec3(0.0001))));
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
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
  uniform float uFogDensity;
  uniform float uEmissiveStrength;
  uniform float uRimStrength;
  uniform float uAmbient;
  uniform float uSpecular;
  uniform float uFlash;
  uniform float uDemon;
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPosition);
    vec3 L = normalize(uLightDirection);

    // Wrapped diffuse gives illustrated faces a generous light lobe. Two hard
    // thresholds produce exactly three tonal bands, with only a 0.012 AA edge.
    float wrappedNdl = dot(N, L) * 0.5 + 0.5;
    float middleBand = smoothstep(0.365, 0.377, wrappedNdl);
    float lightBand = smoothstep(0.685, 0.697, wrappedNdl);
    vec3 texel = texture2D(uBaseMap, vUv).rgb;
    vec3 baseColor = uBaseColor * texel;
    vec3 shadowColor = uShadowColor * mix(vec3(1.0), texel, 0.65);
    vec3 middleColor = mix(shadowColor, baseColor, 0.58);
    vec3 albedo = mix(shadowColor, middleColor, middleBand);
    albedo = mix(albedo, baseColor, lightBand);

    // Cool-magenta fill remains visible in the darkest band so silhouettes and
    // facial expressions do not collapse against the crimson environment.
    float skyFill = N.y * 0.5 + 0.5;
    vec3 color = albedo * (uAmbient + skyFill * 0.16);

    // View-space Fresnel is thresholded, not smooth airbrushed lighting.
    float fresnel = 1.0 - max(dot(N, V), 0.0);
    float rim = smoothstep(0.63, 0.68, fresnel);
    float lightSide = smoothstep(-0.35, 0.15, dot(N, L));
    float demonPulse = uDemon * (0.22 + 0.12 * sin(uTime * 8.0));
    color += uRimColor * rim * (uRimStrength + demonPulse) * (0.4 + 0.6 * lightSide);
    vec3 H = normalize(L + V);
    float specularBand = smoothstep(0.925, 0.94, dot(N, H)) * lightBand;
    color += mix(vec3(1.0, 0.78, 0.65), uRimColor, 0.25) * specularBand * uSpecular;
    color += uEmissive * texture2D(uEmissiveMap, vUv).rgb * uEmissiveStrength;
    color = mix(color, vec3(1.0, 0.88, 0.82), uFlash);

    float distanceToCamera = length(cameraPosition - vWorldPosition);
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * distanceToCamera * distanceToCamera);
    color = mix(color, uFogColor, clamp(fogFactor, 0.0, 0.93));
    gl_FragColor = vec4(color, 1.0);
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
    // Resolution-compensated clip-space extrusion keeps ink between 1.5–2.5 px.
    clipPosition.xy += projectedNormal * (uThickness * 2.0 / uResolution) * clipPosition.w;
    gl_Position = clipPosition;
  }
`;

const outlineFragmentShader = /* glsl */ `
  uniform vec3 uInkColor;
  uniform sampler2D uInkMask;
  varying vec2 vUv;
  void main() {
    // R channel: white = ink, black = mask out (eyes, teeth, screens, decals).
    if (texture2D(uInkMask, vUv).r < 0.5) discard;
    gl_FragColor = vec4(uInkColor, 1.0);
    #include <colorspace_fragment>
  }
`;

export class CelMaterial extends ShaderMaterial {
  declare uniforms: Record<string, IUniform>;

  constructor(options: CelMaterialOptions) {
    const base = new Color(options.color);
    const shadow = options.shadow
      ? new Color(options.shadow)
      : base.clone().lerp(new Color('#351538'), 0.66).multiplyScalar(0.72);
    super({
      vertexShader,
      fragmentShader,
      uniforms: {
        uBaseColor: { value: base },
        uShadowColor: { value: shadow },
        uRimColor: { value: new Color(options.rim ?? '#ff9baf') },
        uEmissive: { value: new Color(options.emissive ?? '#000000') },
        uBaseMap: { value: options.map ?? WHITE_TEXTURE },
        uEmissiveMap: { value: options.emissiveMap ?? WHITE_TEXTURE },
        uLightDirection: { value: new Vector3(-0.42, 0.82, 0.38).normalize() },
        uFogColor: { value: new Color('#270916') },
        uFogDensity: { value: 0.0048 },
        uEmissiveStrength: { value: options.emissiveStrength ?? 0 },
        uRimStrength: { value: options.rimStrength ?? 0.42 },
        uAmbient: { value: options.ambient ?? 0.86 },
        uSpecular: { value: options.specular ?? 0.14 },
        uFlash: { value: 0 },
        uDemon: { value: 0 },
        uTime: { value: 0 },
      },
    });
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

  constructor(thickness = 2, inkMask: Texture | null = null) {
    super({
      vertexShader: outlineVertexShader,
      fragmentShader: outlineFragmentShader,
      uniforms: {
        uThickness: { value: thickness },
        uResolution: { value: new Vector2(1920, 1080) },
        uInkColor: { value: new Color('#130912') },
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
  for (const material of outlineMaterials) {
    material.uniforms.uResolution.value.set(width, height);
  }
}
