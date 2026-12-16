import {
  DepthTexture,
  HalfFloatType,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

const CinemaGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uStatic: { value: 0 },
    uDamage: { value: 0 },
    uResolution: { value: new Vector2(1920, 1080) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uStatic;
    uniform float uDamage;
    uniform vec2 uResolution;
    varying vec2 vUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    void main() {
      vec2 uv = vUv;
      float tear = step(0.975, hash(vec2(floor(uv.y * 80.0), floor(uTime * 18.0))));
      uv.x += (tear * sin(uTime * 60.0) * 0.013) * uStatic;
      float aberration = 0.0007 + uStatic * 0.006 + uDamage * 0.003;
      vec2 direction = (uv - 0.5) * aberration;
      float r = texture2D(tDiffuse, uv + direction).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - direction).b;
      vec3 color = vec3(r, g, b);

      // UE-style filmic contrast with warm highlights and violet-black shadows.
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(luma), color, 1.10);
      color = (color - 0.18) * 1.055 + 0.18;
      color += vec3(0.022, -0.005, 0.016) * (1.0 - smoothstep(0.0, 0.3, luma));
      color += vec3(0.025, 0.01, -0.012) * smoothstep(0.55, 1.4, luma);

      vec2 centered = vUv - 0.5;
      float vignette = smoothstep(0.78, 0.22, length(centered * vec2(1.0, 0.82)));
      color *= mix(0.69, 1.0, vignette);
      color += vec3(0.28, -0.04, -0.02) * uDamage * (1.0 - vignette);

      float grain = hash(vUv * uResolution + fract(uTime) * 173.0) - 0.5;
      color += grain * 0.018;
      color += (hash(vec2(floor(vUv.y * 420.0), floor(uTime * 24.0))) - 0.5) * uStatic * 0.11;
      gl_FragColor = vec4(max(color, 0.0), 1.0);
    }
  `,
};


const CinematicDOFShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uNear: { value: 0.1 },
    uFar: { value: 900 },
    uFocus: { value: 3 },
    uFocusRange: { value: 0.5 },
    uStrength: { value: 0 },
    uMaxBlur: { value: 8 },
    uAOStrength: { value: 0.72 },
    uInvProjection: { value: null },
    uResolution: { value: new Vector2(1920, 1080) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    #include <packing>
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform float uNear;
    uniform float uFar;
    uniform float uFocus;
    uniform float uFocusRange;
    uniform float uStrength;
    uniform float uMaxBlur;
    uniform float uAOStrength;
    uniform mat4 uInvProjection;
    uniform vec2 uResolution;
    varying vec2 vUv;

    float viewDistance(vec2 uv) {
      float depth = texture2D(tDepth, uv).x;
      return -perspectiveDepthToViewZ(depth, uNear, uFar);
    }
    vec3 viewPosition(vec2 uv) {
      float depth = texture2D(tDepth, uv).x;
      vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
      vec4 view = uInvProjection * clip;
      return view.xyz / max(view.w, 0.00001);
    }
    float depthAwareAO(vec2 uv) {
      if (uAOStrength <= 0.001 || texture2D(tDepth, uv).x > 0.99998) return 1.0;
      vec2 texel = 1.0 / uResolution;
      vec3 p = viewPosition(uv);
      vec3 pr = viewPosition(uv + vec2(texel.x, 0.0));
      vec3 pl = viewPosition(uv - vec2(texel.x, 0.0));
      vec3 pu = viewPosition(uv + vec2(0.0, texel.y));
      vec3 pd = viewPosition(uv - vec2(0.0, texel.y));
      vec3 dx = abs(pr.z - p.z) < abs(p.z - pl.z) ? pr - p : p - pl;
      vec3 dy = abs(pu.z - p.z) < abs(p.z - pd.z) ? pu - p : p - pd;
      vec3 normal = normalize(cross(dx, dy));
      if (normal.z < 0.0) normal = -normal;
      float radiusPixels = clamp(155.0 / max(0.5, -p.z) * (uResolution.x / 960.0), 3.0, 34.0);
      float occlusion = 0.0;
      for (int i = 0; i < 12; i++) {
        float fi = float(i) + 0.5;
        float angle = fi * 2.399963;
        float radius = sqrt(fi / 12.0) * radiusPixels;
        vec2 sampleUv = clamp(uv + vec2(cos(angle), sin(angle)) * texel * radius, vec2(0.002), vec2(0.998));
        if (texture2D(tDepth, sampleUv).x > 0.99998) continue;
        vec3 delta = viewPosition(sampleUv) - p;
        float distanceToSample = length(delta);
        float horizon = max(0.0, dot(normal, delta / max(distanceToSample, 0.0001)) - 0.12);
        float range = 1.0 - smoothstep(0.055, 0.48, distanceToSample);
        occlusion += horizon * range;
      }
      return clamp(1.0 - occlusion / 12.0 * 2.25 * uAOStrength, 0.30, 1.0);
    }
    float circleOfConfusion(float distanceToCamera) {
      float delta = distanceToCamera - uFocus;
      float farBlur = smoothstep(uFocusRange, uFocusRange * 4.2, delta);
      float nearBlur = smoothstep(uFocusRange * 0.55, uFocusRange * 2.8, -delta) * 0.68;
      return max(farBlur, nearBlur) * uMaxBlur * uStrength;
    }
    void main() {
      vec4 center = texture2D(tDiffuse, vUv);
      float ao = depthAwareAO(vUv);
      float blur = circleOfConfusion(viewDistance(vUv));
      if (blur < 0.35) { gl_FragColor = vec4(center.rgb * ao, center.a); return; }
      vec3 color = center.rgb;
      float total = 1.0;
      for (int i = 0; i < 12; i++) {
        float fi = float(i) + 0.5;
        float angle = fi * 2.399963;
        float radius = sqrt(fi / 12.0) * blur;
        vec2 offset = vec2(cos(angle) / uResolution.x, sin(angle) / uResolution.y) * radius;
        vec2 sampleUv = clamp(vUv + offset, vec2(0.001), vec2(0.999));
        float sampleBlur = circleOfConfusion(viewDistance(sampleUv));
        float weight = mix(0.28, 1.0, smoothstep(0.0, max(blur, 0.001), sampleBlur));
        color += texture2D(tDiffuse, sampleUv).rgb * weight;
        total += weight;
      }
      gl_FragColor = vec4(color / total * mix(ao, 1.0, clamp(blur / max(uMaxBlur, 0.001), 0.0, 0.72)), center.a);
    }
  `,
};

class SceneDepthDOFPass extends ShaderPass {
  override render(renderer: WebGLRenderer, writeBuffer: WebGLRenderTarget, readBuffer: WebGLRenderTarget, deltaTime: number, maskActive: boolean): void {
    this.uniforms.tDepth.value = readBuffer.depthTexture;
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }
}

export class PostFX {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  private readonly grade: ShaderPass;
  private readonly fxaa: ShaderPass;
  private readonly dof: SceneDepthDOFPass;
  private cinema: boolean;
  private focusTarget = 3;
  private focusCurrent = 3;
  private focusStrengthTarget = 0;
  private focusStrength = 0;
  private lastTime = 0;

  constructor(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, cinema: boolean) {
    const size = renderer.getSize(new Vector2());
    this.cinema = cinema;
    const target = new WebGLRenderTarget(size.x, size.y, {
      type: HalfFloatType,
      samples: cinema ? 4 : 0,
    });
    target.depthTexture = new DepthTexture(size.x, size.y, UnsignedIntType);
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.dof = new SceneDepthDOFPass(CinematicDOFShader);
    this.dof.enabled = false;
    this.dof.uniforms.uNear.value = camera.near;
    this.dof.uniforms.uFar.value = camera.far;
    this.dof.uniforms.uInvProjection.value = camera.projectionMatrixInverse;
    this.dof.uniforms.uAOStrength.value = cinema ? 0.72 : 0;
    this.composer.addPass(this.dof);
    this.bloom = new UnrealBloomPass(size.clone(), 0.44, 0.38, 1.12);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(CinemaGradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    this.fxaa = new ShaderPass(FXAAShader);
    this.fxaa.enabled = !cinema;
    this.composer.addPass(this.fxaa);
    this.setSize(size.x, size.y, renderer.getPixelRatio());
  }

  setQuality(cinema: boolean): void {
    this.cinema = cinema;
    this.dof.uniforms.uAOStrength.value = cinema ? 0.72 : 0;
    if (!cinema) { this.focusStrength = 0; this.focusStrengthTarget = 0; this.dof.enabled = false; }
    const samples = cinema ? 4 : 0;
    for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (target.samples !== samples) {
        target.samples = samples;
        target.dispose();
      }
    }
    this.fxaa.enabled = !cinema;
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.grade.uniforms.uResolution.value.set(width * pixelRatio, height * pixelRatio);
    this.fxaa.material.uniforms.resolution.value.set(1 / (width * pixelRatio), 1 / (height * pixelRatio));
    this.dof.uniforms.uResolution.value.set(width * pixelRatio, height * pixelRatio);
    this.dof.uniforms.uMaxBlur.value = this.cinema ? 8.5 * Math.min(pixelRatio, 1.4) : 0;
  }

  setCinematicFocus(distance: number, strength: number): void {
    this.focusTarget = Math.max(0.2, distance);
    this.focusStrengthTarget = Math.max(0, Math.min(1, strength));
  }

  render(time: number, staticAmount: number, damageAmount: number): void {
    const dt = Math.min(0.05, Math.max(0.001, time - this.lastTime));
    this.lastTime = time;
    const focusBlend = 1 - Math.exp(-dt * 7);
    this.focusCurrent += (this.focusTarget - this.focusCurrent) * focusBlend;
    this.focusStrength += (this.focusStrengthTarget - this.focusStrength) * (1 - Math.exp(-dt * 5));
    this.dof.enabled = this.cinema;
    this.dof.uniforms.uFocus.value = this.focusCurrent;
    this.dof.uniforms.uStrength.value = this.focusStrength;
    this.dof.uniforms.uFocusRange.value = 0.38 + this.focusCurrent * 0.055;
    this.grade.uniforms.uTime.value = time;
    this.grade.uniforms.uStatic.value = staticAmount;
    this.grade.uniforms.uDamage.value = damageAmount;
    this.composer.render(dt);
  }

  dispose(): void {
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
  }
}
