import { AdditiveBlending, Color, DoubleSide, ShaderMaterial } from 'three';

const beamMaterials = new Set<ShaderMaterial>();

/** Soft view-aligned participating-media approximation for theatrical light cones. */
export function createVolumetricMaterial(color: Color | string, opacity = 0.065): ShaderMaterial {
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: {
      uColor: { value: new Color(color) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPosition;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorldPosition = world.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPosition;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        vec3 V = normalize(cameraPosition - vWorldPosition);
        float throughVolume = pow(abs(dot(normalize(vWorldNormal), V)), 1.7);
        float edgeFade = smoothstep(0.04, 0.58, throughVolume);
        float axial = smoothstep(0.02, 0.24, vUv.y) * (1.0 - smoothstep(0.94, 1.0, vUv.y));
        float dust = 0.88 + 0.12 * hash(floor(vUv * vec2(36.0, 80.0) + vec2(0.0, uTime * 0.7)));
        float alpha = uOpacity * axial * edgeFade * dust;
        gl_FragColor = vec4(uColor * 1.18, alpha);
        #include <colorspace_fragment>
      }
    `,
  });
  material.toneMapped = false;
  beamMaterials.add(material);
  return material;
}

export function updateVolumetricRendering(time: number): void {
  for (const material of beamMaterials) material.uniforms.uTime.value = time;
}

export function disposeVolumetricMaterial(material: ShaderMaterial): void {
  beamMaterials.delete(material);
  material.dispose();
}
