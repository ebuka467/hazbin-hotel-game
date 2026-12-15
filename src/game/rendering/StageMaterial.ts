import { MeshStandardMaterial, type DataTexture, type MeshStandardMaterialParameters } from 'three';

export type StageMaterialParameters = MeshStandardMaterialParameters & {
  /** Legacy world-dressing argument; intentionally ignored (no hard toon bands). */
  gradientMap?: DataTexture;
};

/** Clean, rough architectural satin that responds to the theatrical spot rig. */
export class StageMaterial extends MeshStandardMaterial {
  constructor(parameters: StageMaterialParameters = {}) {
    const values = { ...parameters };
    delete values.gradientMap;
    super({ roughness: 0.78, metalness: 0.025, ...values });
  }
}
