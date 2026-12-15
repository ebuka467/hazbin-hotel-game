import {
  HalfFloatType,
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

export class PostFX {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  private readonly grade: ShaderPass;
  private readonly fxaa: ShaderPass;

  constructor(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, cinema: boolean) {
    const size = renderer.getSize(new Vector2());
    const target = new WebGLRenderTarget(size.x, size.y, {
      type: HalfFloatType,
      samples: cinema ? 4 : 0,
    });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(size.clone(), 0.62, 0.45, 0.92);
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
  }

  render(time: number, staticAmount: number, damageAmount: number): void {
    this.grade.uniforms.uTime.value = time;
    this.grade.uniforms.uStatic.value = staticAmount;
    this.grade.uniforms.uDamage.value = damageAmount;
    this.composer.render();
  }
}
