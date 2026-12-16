import type { CharacterRig, RigAnimationState } from './CharacterFactory';

type Vec3Tuple = [number, number, number];
type JointName = 'hips' | 'torso' | 'head' | 'leftArm' | 'rightArm' | 'leftElbow' | 'rightElbow' | 'leftLeg' | 'rightLeg' | 'leftKnee' | 'rightKnee' | 'weapon';
interface Pose {
  joints: Record<JointName, Vec3Tuple>;
  bob: number;
  crouch: number;
  lunge: number;
  stretch: number;
  extraSwing: number;
  extraLift: number;
  wing: number;
}
type PosePatch = Partial<Omit<Pose, 'joints'>> & { joints?: Partial<Record<JointName, Vec3Tuple>> };
type Frame = [number, PosePatch];

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
const smooth = (value: number): number => { const t = clamp01(value); return t * t * (3 - 2 * t); };
const easeOut = (value: number): number => 1 - Math.pow(1 - clamp01(value), 3);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mixVec = (a: Vec3Tuple, b: Vec3Tuple, t: number): Vec3Tuple => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

function neutralPose(): Pose {
  return {
    joints: {
      hips: [0, 0, 0], torso: [0, 0, 0], head: [0, 0, 0],
      leftArm: [-0.06, 0, -0.11], rightArm: [-0.05, 0, 0.10],
      leftElbow: [-0.24, 0, 0], rightElbow: [-0.27, 0, 0],
      leftLeg: [0, 0, -0.025], rightLeg: [0, 0, 0.025],
      leftKnee: [0.025, 0, 0], rightKnee: [0.025, 0, 0],
      weapon: [-0.2, 0, -0.12],
    },
    bob: 0, crouch: 0, lunge: 0, stretch: 0, extraSwing: 0, extraLift: 0, wing: 0,
  };
}

function materialize(patch: PosePatch, neutral: Pose): Pose {
  const joints = { ...neutral.joints };
  for (const [key, value] of Object.entries(patch.joints ?? {})) joints[key as JointName] = value as Vec3Tuple;
  return {
    joints,
    bob: patch.bob ?? neutral.bob,
    crouch: patch.crouch ?? neutral.crouch,
    lunge: patch.lunge ?? neutral.lunge,
    stretch: patch.stretch ?? neutral.stretch,
    extraSwing: patch.extraSwing ?? neutral.extraSwing,
    extraLift: patch.extraLift ?? neutral.extraLift,
    wing: patch.wing ?? neutral.wing,
  };
}

function blendInto(target: Pose, from: Pose, to: Pose, amount: number): void {
  for (const key of Object.keys(target.joints) as JointName[]) target.joints[key] = mixVec(from.joints[key], to.joints[key], amount);
  target.bob = mix(from.bob, to.bob, amount);
  target.crouch = mix(from.crouch, to.crouch, amount);
  target.lunge = mix(from.lunge, to.lunge, amount);
  target.stretch = mix(from.stretch, to.stretch, amount);
  target.extraSwing = mix(from.extraSwing, to.extraSwing, amount);
  target.extraLift = mix(from.extraLift, to.extraLift, amount);
  target.wing = mix(from.wing, to.wing, amount);
}

function sample(frames: Frame[], phase: number, neutral: Pose, target: Pose): void {
  const prepared = frames.map(([time, patch]) => [time, materialize(patch, neutral)] as const);
  if (phase <= prepared[0][0]) { blendInto(target, prepared[0][1], prepared[0][1], 1); return; }
  for (let i = 1; i < prepared.length; i += 1) {
    if (phase <= prepared[i][0]) {
      const [ta, a] = prepared[i - 1];
      const [tb, b] = prepared[i];
      blendInto(target, a, b, smooth((phase - ta) / Math.max(0.001, tb - ta)));
      return;
    }
  }
  const last = prepared[prepared.length - 1][1];
  blendInto(target, last, last, 1);
}

/** Every light route has distinct silhouettes at anticipation, contact and recovery. */
function lightFrames(id: string, step: number, demon: boolean): Frame[] {
  const side = step % 2 === 0 ? 1 : -1;
  const attackArm = side > 0 ? 'rightArm' : 'leftArm';
  const attackElbow = side > 0 ? 'rightElbow' : 'leftElbow';
  const otherArm = side > 0 ? 'leftArm' : 'rightArm';
  const otherElbow = side > 0 ? 'leftElbow' : 'rightElbow';
  if (id === 'carmilla') {
    if (step === 1) return [
      [0, { joints: { leftLeg: [0.45, 0, 0.05], leftKnee: [0.7, 0, 0], torso: [0.08, -0.25, 0] }, crouch: 0.06 }],
      [0.24, { joints: { leftLeg: [-0.75, 0, 0.38], leftKnee: [1.05, 0, 0], torso: [-0.12, 0.3, -0.12] }, crouch: 0.04 }],
      [0.38, { joints: { leftLeg: [-1.24, 0, 0.72], leftKnee: [0.02, 0, 0], rightArm: [-0.6, 0, -1.05], leftArm: [-0.4, 0, 1.15], torso: [-0.15, -0.3, -0.2], head: [0.12, 0, 0.08] }, lunge: 0.16, stretch: 0.035 }],
      [1, {}],
    ];
    if (step === 2) return [
      [0, { joints: { rightLeg: [0.4, 0, -0.4], rightKnee: [0.95, 0, 0], hips: [0, 0, -0.18] } }],
      [0.24, { joints: { rightLeg: [-1.05, 0, -0.65], rightKnee: [0.65, 0, 0], hips: [0, -0.4, -0.28], leftArm: [-0.5, 0, 1.25], rightArm: [-0.8, 0, -1.1] } }],
      [0.38, { joints: { rightLeg: [-1.42, 0, -0.52], rightKnee: [0, 0, 0], hips: [0, 0.1, 0.24], torso: [-0.16, -0.45, -0.28], leftArm: [-0.3, 0, 1.45], rightArm: [-0.4, 0, -1.35] }, lunge: 0.2 }],
      [1, {}],
    ];
    if (step === 4) return [
      [0, { joints: { leftLeg: [0.4, 0, 0.1], rightLeg: [0.4, 0, -0.1], leftKnee: [0.8, 0, 0], rightKnee: [0.8, 0, 0], leftArm: [-0.5, 0, 0.8], rightArm: [-0.5, 0, -0.8] }, crouch: 0.16 }],
      [0.24, { joints: { leftLeg: [-0.75, 0, 0.2], rightLeg: [0.55, 0, -0.2], leftKnee: [1.0, 0, 0], torso: [0.2, -0.25, 0] }, bob: 0.16 }],
      [0.46, { joints: { hips: [0, 0.3, 0], leftLeg: [-1.5, 0, 0.5], rightLeg: [-0.9, 0, -0.55], leftKnee: [0, 0, 0], rightKnee: [0.05, 0, 0], leftArm: [-2.3, 0, 0.8], rightArm: [-0.7, 0, -1.35], torso: [-0.2, 0, 0.15], head: [-0.12, 0, 0] }, bob: 0.46, lunge: 0.28, stretch: 0.075 }],
      [0.74, { joints: { leftLeg: [-0.35, 0, 0.1], rightLeg: [-0.35, 0, -0.1], leftKnee: [0.8, 0, 0], rightKnee: [0.8, 0, 0] }, crouch: 0.12 }],
      [1, {}],
    ];
    if (step >= 3) {
      const finale = step === 5;
      return [
        [0, { joints: { rightLeg: [0.5, 0, -0.15], rightKnee: [1.0, 0, 0], leftArm: [-0.5, 0, 0.9], rightArm: [-0.5, 0, -0.9] }, crouch: 0.1 }],
        [0.22, { joints: { hips: [0, -0.8, 0], rightLeg: [-0.8, 0, -0.7], rightKnee: [1.15, 0, 0], torso: [0.15, 0.5, 0] }, bob: 0.1 }],
        [0.46, { joints: { hips: [0, Math.PI * (finale ? 2 : 1), 0], rightLeg: finale ? [-1.35, 0, -0.58] : [1.25, 0, -0.25], leftLeg: finale ? [-0.85, 0, 0.38] : [0, 0, 0.025], rightKnee: [0.02, 0, 0], leftKnee: finale ? [0.05, 0, 0] : [0.025, 0, 0], leftArm: [-0.2, 0, 1.5], rightArm: [-0.2, 0, -1.5], torso: finale ? [-0.22, -0.2, 0.28] : [0.32, 0, -0.12] }, bob: finale ? 0.4 : 0.18, lunge: 0.22, stretch: 0.06 }],
        [0.72, { joints: { hips: [0, Math.PI * (finale ? 4 : 2), 0], leftLeg: [-1.3, 0, 0.52], rightLeg: [0.25, 0, -0.2], leftKnee: [0.05, 0, 0], leftArm: [-0.6, 0, 1.25], rightArm: [-0.6, 0, -1.25] }, bob: finale ? 0.3 : 0.1 }],
        [1, {}],
      ];
    }
  }
  if (id === 'angel') {
    if (step === 3 || step === 5) return [
      [0, { joints: { leftArm: [0.4, 0, 0.6], rightArm: [0.4, 0, -0.6], leftElbow: [-1.3, 0, 0], rightElbow: [-1.3, 0, 0], torso: [0.14, 0, 0] }, extraLift: -0.6, crouch: 0.1 }],
      [step === 5 ? 0.46 : 0.42, { joints: { leftArm: [-1.45, 0.2, 0.28], rightArm: [-1.45, -0.2, -0.28], leftElbow: [-0.12, 0, 0], rightElbow: [-0.12, 0, 0], torso: [-0.14, 0.3, 0] }, extraLift: -1.35, extraSwing: 0.6, lunge: 0.22 }],
      [0.58, { joints: { leftArm: [-1.1, -0.4, 0.7], rightArm: [-1.1, 0.4, -0.7], leftElbow: [-0.5, 0, 0], rightElbow: [-0.5, 0, 0], hips: [0, 0.55, 0] }, extraLift: -0.9, extraSwing: -0.7 }],
      [1, {}],
    ];
    if (step === 4) return [
      [0, { joints: { leftLeg: [0.4, 0, 0.1], leftKnee: [1.1, 0, 0], torso: [0.18, -0.4, 0] } }],
      [0.4, { joints: { leftLeg: [-1.6, 0, 0.35], leftKnee: [0.05, 0, 0], torso: [-0.3, 0.45, -0.18], leftArm: [-0.8, 0, 1.0], rightArm: [-1.1, 0, -0.4] }, bob: 0.16, extraLift: -1.1 }],
      [1, {}],
    ];
  }
  if (id === 'vaggie') {
    if (step === 5) return [
      [0, { joints: { rightArm: [0.75, 0, -0.5], rightElbow: [-1.1, 0, 0], leftArm: [-1.2, 0, 0.5], torso: [0.18, -0.65, 0], weapon: [0.25, 0, -0.3] }, crouch: 0.13 }],
      [0.24, { joints: { hips: [0, -1.2, 0], rightArm: [-1.4, 0, -0.9], weapon: [-1.2, 0, 0], leftArm: [-0.5, 0, 1.0] }, crouch: 0.16 }],
      [0.46, { joints: { hips: [0, Math.PI * 2, 0], rightArm: [-1.5, 0, -1.25], rightElbow: [-0.1, 0, 0], weapon: [Math.PI - 0.2, 0, -0.25], leftArm: [-0.6, 0, 1.15], rightLeg: [-0.4, 0, -0.25] }, lunge: 0.28, bob: 0.08 }],
      [0.68, { joints: { rightArm: [-1.7, 0, 0], rightElbow: [0, 0, 0], leftArm: [-1.45, 0, 0.45], torso: [-0.25, 0.35, 0], weapon: [Math.PI + 0.05, 0, 0] }, lunge: 0.52 }],
      [1, {}],
    ];
    if (step % 2 === 1) return [
      [0, { joints: { rightArm: [0.5, 0, -0.42], rightElbow: [-1.2, 0, 0], leftArm: [-1.05, 0, 0.5], torso: [0.15, -0.55, 0], weapon: [0.3, 0, 0] }, crouch: 0.07 }],
      [0.38, { joints: { rightArm: [-1.62, 0, 0.08], rightElbow: [-0.02, 0, 0], leftArm: [-1.5, 0, 0.55], torso: [-0.22, 0.38, 0], rightLeg: [-0.42, 0, -0.06], leftLeg: [0.28, 0, 0.04], weapon: [Math.PI + 0.03, 0, 0] }, lunge: 0.42 }],
      [1, {}],
    ];
  }
  if (id === 'charlie' || id === 'lucifer') {
    if (step === 5) return [
      [0, { joints: { rightArm: [0.45, 0, -0.55], rightElbow: [-1.1, 0, 0], leftArm: [-1.2, 0, 0.6], torso: [0.2, -0.5, 0], weapon: [0.2, 0, 0] }, crouch: 0.14 }],
      [0.28, { joints: { hips: [0, -0.8, 0], rightArm: [-2.4, 0, -0.55], leftArm: [-1.7, 0, 0.8], weapon: [-0.4, 0, 0] }, bob: 0.14, wing: 0.7 }],
      [0.46, { joints: { hips: [0, Math.PI * 2, 0], rightArm: [-2.8, 0, -0.25], rightElbow: [-0.1, 0, 0], leftArm: [-2.5, 0, 0.35], leftElbow: [-0.2, 0, 0], torso: [-0.2, 0, 0], head: [-0.2, 0, 0], weapon: [0, 0, 0.3] }, bob: id === 'lucifer' ? 0.32 : 0.22, wing: 1.15, stretch: 0.07 }],
      [0.7, { joints: { rightArm: [-0.9, 0, -0.45], leftArm: [-1.4, 0, 0.6], torso: [0.28, 0.2, 0], weapon: [1.2, 0, 0] }, wing: -0.25 }],
      [1, {}],
    ];
    if (step === 4) return [
      [0, { joints: { rightArm: [0.4, 0, -0.6], rightElbow: [-1.1, 0, 0], leftArm: [-1.2, 0, 0.6], torso: [0.2, -0.4, 0] }, crouch: 0.12 }],
      [0.46, { joints: { rightArm: [-2.65, 0, -0.35], rightElbow: [-0.15, 0, 0], leftArm: [-2.1, 0, 0.5], torso: [-0.28, 0.4, 0], rightLeg: [-0.5, 0, -0.1], weapon: [-0.25, 0, 0] }, bob: 0.22, wing: 0.8, stretch: 0.06 }],
      [1, {}],
    ];
    if (step % 2 === 1) return [
      [0, { joints: { rightArm: [0.45, 0, -0.45], rightElbow: [-1.15, 0, 0], leftArm: [-1.0, 0, 0.55], torso: [0.14, -0.45, 0], weapon: [2.5, 0, 0] }, crouch: 0.06 }],
      [0.38, { joints: { rightArm: [-1.5, 0, -0.15], rightElbow: [0, 0, 0], leftArm: [-1.25, 0, 0.65], torso: [-0.2, 0.45, 0], rightLeg: [-0.35, 0, -0.08], weapon: [Math.PI + 0.08, 0, 0] }, lunge: 0.34, wing: 0.25 }],
      [1, {}],
    ];
    return [
      [0, { joints: { hips: [0, -0.5, 0], rightArm: [-1.1, 0, -1.0], rightElbow: [-0.5, 0, 0], leftArm: [-0.8, 0, 0.65], weapon: [2.2, 0, -0.4] }, crouch: 0.07 }],
      [0.38, { joints: { hips: [0, 0.5, 0], rightArm: [-1.25, 0.2, 0.85], rightElbow: [-0.15, 0, 0], leftArm: [-0.7, 0, 0.9], torso: [-0.15, 0.45, -0.12], weapon: [Math.PI - 0.15, 0, 0.25] }, lunge: 0.24, wing: 0.45 }],
      [1, {}],
    ];
  }
  if (id === 'rosie') {
    if (step === 5) return [
      [0, { joints: { leftLeg: [0.2, 0, 0.12], rightLeg: [-0.2, 0, -0.12], leftKnee: [0.45, 0, 0], rightKnee: [0.45, 0, 0], leftArm: [-0.5, 0, 0.8], rightArm: [-0.3, 0, -0.5], head: [0.16, 0, 0.1] }, crouch: 0.2 }],
      [0.3, { joints: { hips: [0, -0.8, 0], rightArm: [-1.5, 0, -1.1], leftArm: [-0.5, 0, 1.1], weapon: [2.5, 0, 0] }, bob: 0.12 }],
      [0.46, { joints: { hips: [0, Math.PI * 2, 0], rightArm: [-1.35, 0, -1.25], rightElbow: [-0.1, 0, 0], leftArm: [-0.5, 0, 1.3], torso: [-0.15, 0, 0.15], weapon: [Math.PI, 0, 0] }, bob: 0.18, lunge: 0.2 }],
      [0.74, { joints: { leftKnee: [0.5, 0, 0], rightKnee: [0.5, 0, 0], leftArm: [-0.4, 0, 0.75], rightArm: [-0.3, 0, -0.45], head: [0.18, 0, -0.08] }, crouch: 0.18 }],
      [1, {}],
    ];
    if (step === 4) return [
      [0, { joints: { rightArm: [0.4, 0, -0.5], rightElbow: [-1.1, 0, 0], torso: [0.2, -0.4, 0] }, crouch: 0.12 }],
      [0.46, { joints: { rightArm: [-2.55, 0, -0.25], rightElbow: [-0.1, 0, 0], leftArm: [-1.5, 0, 0.8], torso: [-0.3, 0.35, 0], rightLeg: [-0.35, 0, -0.1], weapon: [-0.1, 0, 0] }, bob: 0.2, stretch: 0.055 }],
      [1, {}],
    ];
    return [
      [0, { joints: { rightArm: [0.45, 0, -0.4], rightElbow: [-1.2, 0, 0], leftArm: [-0.6, 0, 0.7], torso: [0.12, -0.35, 0], weapon: [2.4, 0, 0] }, crouch: 0.05 }],
      [0.38, { joints: { rightArm: [-1.5, 0, step === 2 ? -0.45 : 0], rightElbow: [0, 0, 0], leftArm: [-0.8, 0, 0.9], torso: [-0.18, 0.38, 0], weapon: [Math.PI, 0, step === 2 ? -0.35 : 0] }, lunge: 0.32 }],
      [1, {}],
    ];
  }
  if (id === 'velvette') {
    if (step === 4) return [
      [0, { joints: { rightLeg: [0.5, 0, -0.2], rightKnee: [1.1, 0, 0], leftArm: [-0.6, 0, 0.8], torso: [0.18, -0.5, 0] }, crouch: 0.12 }],
      [0.46, { joints: { hips: [0, Math.PI * 2, 0], rightLeg: [-1.45, 0, -0.65], rightKnee: [0, 0, 0], torso: [-0.25, 0, 0.3], leftArm: [-0.5, 0, 1.3], rightArm: [-0.8, 0, -1.0] }, bob: 0.16, lunge: 0.2 }],
      [1, {}],
    ];
    if (step === 5) return [
      [0, { joints: { rightArm: [0.3, 0, -0.6], rightElbow: [-1.5, 0, 0], leftArm: [-1.1, 0, 0.8], head: [0, -0.35, -0.1] }, crouch: 0.1 }],
      [0.24, { joints: { hips: [0, -1.2, 0], rightArm: [-1.8, 0, -0.9], weapon: [1.2, 0, 0] }, bob: 0.12 }],
      [0.46, { joints: { hips: [0, Math.PI * 2, 0], rightArm: [-1.45, 0, -0.45], rightElbow: [-0.1, 0, 0], leftArm: [-2.1, 0, 0.65], head: [-0.1, 0.25, -0.12], torso: [-0.15, 0, -0.12], weapon: [1.55, 0, 0] }, bob: 0.22, lunge: 0.25, stretch: 0.045 }],
      [0.7, { joints: { hips: [0, Math.PI * 2 - 0.5, 0], rightArm: [-2.4, 0, -0.35], leftArm: [-0.6, 0, 0.9], head: [0, -0.4, 0.14], weapon: [0.8, 0, 0] } }],
      [1, {}],
    ];
    const phoneBeat = step >= 2;
    return [
      [0, { joints: { [attackArm]: [0.35, 0, side * -0.45], [attackElbow]: [-1.3, 0, 0], torso: [0.12, side * -0.4, 0], head: [0, side * 0.25, side * 0.08] }, crouch: 0.05 }],
      [0.38, { joints: { [attackArm]: [-1.45, 0, side * (phoneBeat ? -0.25 : -0.6)], [attackElbow]: [0, 0, 0], [otherArm]: [-0.6, 0, side * 0.85], torso: [-0.18, side * 0.5, side * -0.12], head: [0, side * -0.25, side * -0.1], weapon: phoneBeat ? [1.45, 0, 0] : [-0.2, 0, -0.12] }, lunge: 0.25, stretch: 0.025 }],
      [1, {}],
    ];
  }
  if (id === 'valentino') {
    if (step === 5) return [
      [0, { joints: { leftArm: [-0.5, 0, 0.6], rightArm: [0.4, 0, -0.6], rightElbow: [-1.3, 0, 0], torso: [0.15, -0.3, 0] }, crouch: 0.12, wing: 0.3 }],
      [0.28, { joints: { leftArm: [-2.1, 0, 0.8], rightArm: [-1.0, 0, -0.9], head: [-0.12, 0, 0] }, wing: 1.1, bob: 0.16 }],
      [0.46, { joints: { leftArm: [-1.45, -0.15, 0.25], rightArm: [-1.45, 0.15, -0.25], leftElbow: [0, 0, 0], rightElbow: [0, 0, 0], torso: [-0.2, 0, 0], weapon: [1.45, 0, 0], rightLeg: [-0.4, 0, -0.1] }, wing: 0.85, lunge: 0.35, stretch: 0.05 }],
      [1, {}],
    ];
    if (step === 2) return [
      [0, { joints: { leftArm: [-0.5, 0, 1.0], rightArm: [-0.5, 0, -1.0], torso: [0.2, -0.4, 0] }, crouch: 0.12, wing: -0.3 }],
      [0.38, { joints: { leftArm: [-1.1, 0, 1.4], rightArm: [-1.1, 0, -1.4], torso: [-0.3, 0.4, 0], head: [-0.12, 0, 0] }, wing: 1.25, lunge: 0.25, stretch: 0.06 }],
      [1, {}],
    ];
    if (step === 4) return [
      [0, { joints: { leftArm: [-0.6, 0, 0.8], rightArm: [-0.6, 0, -0.8], leftElbow: [-1.4, 0, 0], rightElbow: [-1.4, 0, 0] }, crouch: 0.12, wing: 0.4 }],
      [0.46, { joints: { leftArm: [-1.45, 0, 0.18], rightArm: [-1.45, 0, -0.18], leftElbow: [-0.45, 0, 0], rightElbow: [-0.45, 0, 0], torso: [-0.2, 0, 0], head: [-0.12, 0, 0] }, lunge: 0.42, wing: 0.7 }],
      [1, {}],
    ];
    return [
      [0, { joints: { [attackArm]: [0.45, 0, side * -0.6], [attackElbow]: [-1.3, 0, 0], torso: [0.16, side * -0.5, 0] }, crouch: 0.07, wing: 0.25 }],
      [0.38, { joints: { [attackArm]: [-1.4, 0, side * (step === 3 ? -0.1 : -0.95)], [attackElbow]: [0, 0, 0], torso: [-0.2, side * 0.55, 0], weapon: step === 3 ? [1.4, 0, 0] : [-0.2, 0, -0.12] }, lunge: 0.3, wing: 0.75 }],
      [1, {}],
    ];
  }
  if (id === 'alastor') {
    if (step < 5) {
      if (step === 3) return [
        [0, { joints: { leftArm: [0.4, 0, 0.5], leftElbow: [-1.2, 0, 0], rightArm: [-0.3, 0, -0.3], head: [0, 0.25, 0] }, crouch: 0.05 }],
        [0.46, { joints: { leftArm: [-1.5, -0.3, 0.75], leftElbow: [-0.15, 0, 0], rightArm: [-0.5, 0, -0.55], torso: [-0.15, -0.45, 0], head: [-0.1, -0.2, 0.08] }, lunge: 0.24 }],
        [1, {}],
      ];
      if (step === 4) return [
        [0, { joints: { rightArm: [0.2, 0, -0.35], leftArm: [-0.5, 0, 0.4], head: [0.12, 0, 0] }, crouch: 0.1 }],
        [0.46, { joints: { rightArm: [-0.85, 0, -0.2], rightElbow: [-0.1, 0, 0], leftArm: [-2.5, 0, 0.3], leftElbow: [-0.2, 0, 0], torso: [-0.15, 0.2, 0], head: [-0.16, -0.15, 0], weapon: [1.45, 0, 0] }, bob: 0.12, lunge: 0.16 }],
        [1, {}],
      ];
      return [
        [0, { joints: { hips: [0, -0.35, 0], rightArm: [-2.2 + step * 0.25, 0, -0.55], rightElbow: [-0.45, 0, 0], leftArm: [-0.3, 0, 0.35], weapon: [0.4, 0, 0] }, crouch: 0.05 }],
        [0.38, { joints: { hips: [0, 0.3, 0], rightArm: [-1.25, 0, step === 2 ? 0.75 : -0.35], rightElbow: [-0.05, 0, 0], leftArm: [-0.4, 0, 0.55], torso: [-0.14, 0.3, 0], weapon: [1.55, 0, step === 2 ? 0.35 : -0.2] }, lunge: 0.24 }],
        [1, {}],
      ];
    }
    if (step === 5) return [
      [0, { joints: { leftArm: [-0.8, 0, 0.45], rightArm: [0.4, 0, -0.3], head: [0.05, -0.2, -0.08], weapon: [0, 0, 0] }, crouch: 0.04 }],
      [0.46, { joints: { leftArm: [-2.6, 0, 0.25], rightArm: [-1.4, 0, -0.7], leftElbow: [-0.2, 0, 0], torso: [-0.15, 0.25, 0], head: [-0.14, 0, 0.08] }, bob: 0.12 }],
      [0.7, { joints: { hips: [0, Math.PI * 2, 0], leftArm: [-1.4, 0, 1.35], rightArm: [-1.45, 0, -1.1], weapon: [-1.4, 0, 0], torso: [-0.2, 0, 0] }, bob: demon ? 0.25 : 0.08 }],
      [1, { joints: { head: [0, 0, -0.06], leftArm: [-0.2, 0, 0.16] } }],
    ];
  }
  if (id === 'pentious') {
    if (step === 2 || step === 5) return [
      [0, { joints: { torso: [0.32, -0.65, 0], leftArm: [-0.5, 0, 0.6], rightArm: [0.5, 0, -0.6], head: [0.2, 0.5, 0] }, crouch: 0.15 }],
      [step === 5 ? 0.46 : 0.38, { joints: { hips: [0, Math.PI * (step === 5 ? 2 : 1), 0], torso: [-0.2, 0.65, 0], head: [-0.1, -0.4, 0], leftArm: [step === 5 ? -2.3 : -1.3, 0, step === 5 ? 0.9 : 0.7], rightArm: [step === 5 ? -2.3 : -0.8, 0, step === 5 ? -0.9 : -0.9], weapon: step === 5 ? [0.8, 0, 0] : [-0.2, 0, -0.12] }, lunge: 0.32, bob: step === 5 ? 0.18 : 0, stretch: step === 5 ? 0.05 : 0 }],
      [0.68, { joints: { hips: [0, step === 5 ? Math.PI * 4 : -0.35, 0], torso: [-0.15, -0.5, 0], head: [0, 0.3, 0] }, lunge: 0.15 }],
      [1, {}],
    ];
    if (step === 4) return [
      [0, { joints: { rightArm: [0.3, 0, -0.45], rightElbow: [-1.25, 0, 0], leftArm: [-0.7, 0, 0.8], torso: [0.14, -0.35, 0] }, crouch: 0.08 }],
      [0.46, { joints: { rightArm: [-1.4, 0, -0.15], rightElbow: [-0.05, 0, 0], leftArm: [-2.25, 0, 0.45], leftElbow: [-0.25, 0, 0], torso: [-0.15, 0.25, 0], head: [-0.1, 0, 0], weapon: [1.45, 0, 0] }, lunge: 0.22 }],
      [1, {}],
    ];
    const cane = step === 1;
    return [
      [0, { joints: { [cane ? 'leftArm' : 'rightArm']: [0.5, 0, cane ? 0.5 : -0.5], [cane ? 'leftElbow' : 'rightElbow']: [-1.3, 0, 0], torso: [0.2, cane ? 0.4 : -0.4, 0] }, crouch: 0.1 }],
      [0.46, { joints: { [cane ? 'leftArm' : 'rightArm']: [-1.35, 0, cane ? 0.3 : -0.25], [cane ? 'leftElbow' : 'rightElbow']: [cane ? -0.1 : -0.7, 0, 0], torso: [-0.22, cane ? -0.35 : 0.4, 0], head: [-0.1, 0, 0] }, lunge: 0.32 }],
      [1, {}],
    ];
  }
  if (id === 'zestial') {
    if (step === 5) return [
      [0, { joints: { leftArm: [-0.65, 0, 0.35], rightArm: [-0.65, 0, -0.35], leftElbow: [-0.7, 0, 0], rightElbow: [-0.7, 0, 0], head: [0.12, 0, 0] }, extraLift: -0.5, crouch: 0.08, wing: 0.25 }],
      [0.32, { joints: { leftArm: [-2.75, 0, 0.28], rightArm: [-2.75, 0, -0.28], leftElbow: [-0.15, 0, 0], rightElbow: [-0.15, 0, 0], torso: [-0.12, 0, 0], head: [-0.18, 0, 0] }, extraLift: -2.1, wing: 0.8, bob: 0.24, stretch: 0.05 }],
      [0.46, { joints: { leftArm: [-1.45, 0, 0.95], rightArm: [-1.45, 0, -0.65], leftElbow: [-0.1, 0, 0], rightElbow: [-0.1, 0, 0], torso: [0.18, 0, 0] }, extraLift: -1.4, extraSwing: 0.55, wing: -0.25, lunge: 0.2 }],
      [1, {}],
    ];
    return [
      [0, { joints: { [attackArm]: [-0.3, 0, side * -0.4], [attackElbow]: [-1.15, 0, 0], torso: [0.06, side * -0.3, 0] }, extraLift: -0.5 }],
      [step >= 3 ? 0.46 : 0.38, { joints: { [attackArm]: [-1.15, side * 0.45, side * -1.05], [attackElbow]: [-0.25, 0, side * 0.2], [otherArm]: [-0.85, 0, side * 0.75], torso: [-0.12, side * 0.55, side * -0.12], head: [-0.08, side * -0.2, 0] }, extraLift: -1.35 + step * 0.08, extraSwing: side * 0.5, lunge: 0.16, wing: 0.45 }],
      [1, {}],
    ];
  }
  if (id === 'vox' && step === 5) return [
    [0, { joints: { leftArm: [0.45, 0, 0.55], rightArm: [0.45, 0, -0.55], leftElbow: [-1.35, 0, 0], rightElbow: [-1.35, 0, 0], head: [0.12, 0, 0], torso: [0.16, 0, 0] }, crouch: 0.12 }],
    [0.28, { joints: { leftArm: [-0.8, 0, 0.9], rightArm: [-0.8, 0, -0.9], leftElbow: [-1.6, 0, 0], rightElbow: [-1.6, 0, 0], head: [-0.12, 0, 0.08] }, crouch: 0.16 }],
    [0.46, { joints: { leftArm: [-1.45, -0.2, 0.32], rightArm: [-1.45, 0.2, -0.32], leftElbow: [-0.05, 0, 0], rightElbow: [-0.05, 0, 0], torso: [-0.25, 0, 0], head: [-0.15, 0, -0.06], rightLeg: [-0.45, 0, -0.1], weapon: [1.45, 0, 0] }, lunge: 0.42, stretch: 0.055 }],
    [0.7, { joints: { leftArm: [-2.2, 0, 0.5], rightArm: [-2.2, 0, -0.5], head: [-0.2, 0, 0] }, lunge: 0.15 }],
    [1, {}],
  ];
  if (id === 'vox') return [
    [0, { joints: { [attackArm]: [0.45, 0, side * -0.45], [attackElbow]: [-1.2, 0, 0], head: [0, side * 0.18, 0], torso: [0.12, side * -0.35, 0] }, crouch: 0.06 }],
    [step >= 3 ? 0.46 : 0.38, { joints: { [attackArm]: [-1.5, 0, side * -0.35], [attackElbow]: [0, 0, 0], [otherArm]: [-0.9, 0, side * 0.5], weapon: [1.5, 0, side * 0.2], head: [0.05, side * -0.22, side * 0.08], torso: [-0.16, side * 0.45, 0] }, lunge: step === 5 ? 0.42 : 0.22, stretch: step === 5 ? 0.05 : 0 }],
    [step === 5 ? 0.64 : 0.55, { joints: { [attackArm]: [-1.3, 0, side * -0.65], [attackElbow]: [-0.35, 0, 0], head: [-0.1, 0, side * -0.1] }, lunge: 0.1 }],
    [1, {}],
  ];
  if (id === 'husk' && step >= 3) return [
    [0, { joints: { rightArm: [0.4, 0, -0.8], rightElbow: [-1.4, 0, 0], leftArm: [-0.8, 0, 0.5], torso: [0.15, -0.5, 0] }, crouch: 0.1 }],
    [0.38, { joints: { hips: [0, step === 5 ? Math.PI * 1.8 : 0.5, 0], rightArm: [-1.45, 0, -1.15], rightElbow: [-0.15, 0, 0], leftArm: [-1.2, 0, 0.8], torso: [-0.18, 0.5, 0], rightLeg: [-0.45, 0, -0.15] }, wing: 0.8, lunge: 0.35 }],
    [1, {}],
  ];
  if (id === 'lucifer' && step === 5) return [
    [0, { joints: { leftArm: [-1.4, 0, 0.6], rightArm: [0.5, 0, -0.5], head: [0.1, -0.3, 0] }, crouch: 0.08 }],
    [0.36, { joints: { leftArm: [-2.8, 0, 0.25], rightArm: [-2.4, 0, -0.3], leftElbow: [-0.1, 0, 0], rightElbow: [-0.2, 0, 0], head: [-0.2, 0, 0] }, wing: 1.1, bob: 0.28 }],
    [0.58, { joints: { leftArm: [-1.1, 0, 0.9], rightArm: [-1.35, 0, -0.8], torso: [0.2, 0, 0], leftLeg: [-0.65, 0, 0.1] }, wing: -0.4, lunge: 0.25 }],
    [1, {}],
  ];
  // Snappy jab/cross, rising hook, launcher, then a committed route-ending blow.
  if (step === 5) return [
    [0, { joints: { rightArm: [0.7, 0, -0.6], rightElbow: [-1.45, 0, 0], leftArm: [-1.15, 0, 0.65], torso: [0.24, -0.7, 0], head: [0, 0.35, 0] }, crouch: 0.16 }],
    [0.28, { joints: { hips: [0, -0.75, 0], rightArm: [0.35, 0, -0.9], leftLeg: [0.3, 0, 0.05], rightLeg: [-0.4, 0, -0.1] }, crouch: 0.2 }],
    [0.46, { joints: { hips: [0, 0.55, 0], rightArm: [-1.62, 0, 0.08], rightElbow: [0, 0, 0], leftArm: [-0.8, 0, 0.8], torso: [-0.28, 0.65, -0.1], rightLeg: [-0.65, 0, -0.08], leftLeg: [0.32, 0, 0.04], head: [-0.12, -0.2, 0] }, lunge: 0.58, stretch: 0.055 }],
    [0.72, { joints: { rightArm: [-1.15, 0, -0.45], rightElbow: [-0.6, 0, 0], torso: [-0.08, 0.25, 0] }, lunge: 0.22 }],
    [1, {}],
  ];
  if (step === 4) return [
    [0, { joints: { rightArm: [0.55, 0, -0.7], rightElbow: [-1.4, 0, 0], torso: [0.22, -0.5, 0] }, crouch: 0.16 }],
    [0.46, { joints: { hips: [0, 0.8, 0], rightArm: [-1.7, 0, -0.35], rightElbow: [-0.4, 0, 0], leftArm: [-0.6, 0, 0.85], torso: [-0.32, 0.55, -0.15], rightLeg: [-0.45, 0, -0.1] }, bob: 0.2, stretch: 0.06 }],
    [1, {}],
  ];
  return [
    [0, { joints: { [attackArm]: [0.5, 0, side * -0.38], [attackElbow]: [-1.25, 0, 0], [otherArm]: [-0.95, 0, side * 0.45], [otherElbow]: [-1.1, 0, 0], torso: [0.1, side * -0.38, 0] }, crouch: 0.035 }],
    [step >= 3 ? 0.46 : 0.38, { joints: { [attackArm]: [-1.5 - step * 0.05, 0, side * -0.06], [attackElbow]: [step === 3 ? -0.65 : 0, 0, 0], [otherArm]: [-1.0, 0, side * 0.55], torso: [-0.16, side * 0.48, side * -0.04], head: [0.03, side * -0.16, 0] }, lunge: 0.18 + step * 0.05, stretch: step === 3 ? 0.04 : 0.015 }],
    [0.64, { joints: { [attackArm]: [-1.15, 0, side * -0.25], [attackElbow]: [-0.55, 0, 0], torso: [-0.05, side * 0.2, 0] }, lunge: 0.08 }],
    [1, {}],
  ];
}

function branchFrames(id: string, branch: number): Frame[] {
  const contact = 0.4;
  if (id === 'carmilla') return [
    [0, { joints: { rightLeg: [0.65, 0, -0.2], rightKnee: [1.35, 0, 0], torso: [0.18, -0.4, 0], leftArm: [-0.6, 0, 1.1] }, crouch: 0.12 }],
    [0.25, { joints: { hips: [0, -0.65, 0], rightLeg: [-0.8, 0, -0.75], rightKnee: [1.4, 0, 0], torso: [-0.2, 0.3, -0.3] }, bob: 0.22 }],
    [contact, { joints: { hips: [0, branch === 3 ? Math.PI * 2 : 0.35, 0], rightLeg: [-1.55 + branch * 0.1, 0, branch === 1 ? -0.8 : 0.3], leftLeg: branch === 3 ? [-0.7, 0, 0.35] : [0.18, 0, 0.08], rightKnee: [0, 0, 0], torso: [-0.32, -0.25, 0.28], leftArm: [-0.5, 0, 1.5], rightArm: [-0.5, 0, -1.4] }, bob: 0.22 + branch * 0.04, lunge: 0.32, stretch: 0.07 }],
    [1, {}],
  ];
  if (id === 'angel') return [
    [0, { joints: { leftArm: [0.6, 0, 0.8], rightArm: [0.6, 0, -0.8], leftElbow: [-1.4, 0, 0], rightElbow: [-1.4, 0, 0] }, extraLift: -0.4, crouch: 0.15 }],
    [contact, { joints: { hips: [0, branch === 3 ? 0.8 : 0, 0], leftArm: [-1.5 + branch * 0.12, 0, 0.45], rightArm: [-1.5 + branch * 0.12, 0, -0.45], leftElbow: [0, 0, 0], rightElbow: [0, 0, 0], torso: [-0.22 - branch * 0.05, 0, 0], rightLeg: branch === 1 ? [-1.1, 0, -0.35] : [-0.55, 0, -0.1], rightKnee: [0, 0, 0] }, extraLift: -1.55 - branch * 0.12, extraSwing: branch % 2 ? 0.4 : -0.4, bob: branch * 0.08, lunge: 0.45, stretch: 0.04 }],
    [1, {}],
  ];
  if (['vaggie', 'charlie', 'lucifer', 'rosie'].includes(id)) {
    if (branch === 2) return [
      [0, { joints: { rightArm: [0.6, 0, -0.7], rightElbow: [-1.2, 0, 0], leftArm: [-1.0, 0, 0.7], torso: [0.2, -0.6, 0], weapon: [2.2, 0, 0] }, crouch: 0.16 }],
      [0.24, { joints: { hips: [0, -0.8, 0], rightArm: [-1.3, 0, -1.2], weapon: [2.8, 0, 0] }, bob: 0.1 }],
      [contact, { joints: { hips: [0, Math.PI * 2, 0], rightArm: [-2.1, 0, -0.55], rightElbow: [-0.1, 0, 0], leftArm: [-1.1, 0, 1.0], torso: [-0.3, 0, 0], weapon: [Math.PI - 0.25, 0, 0] }, bob: 0.28, lunge: 0.35, wing: 0.8, stretch: 0.06 }],
      [1, {}],
    ];
    if (branch === 3) return [
      [0, { joints: { rightArm: [-2.8, 0, -0.35], rightElbow: [-0.35, 0, 0], leftArm: [-2.1, 0, 0.45], torso: [-0.25, -0.25, 0], weapon: [0.3, 0, 0] }, crouch: 0.12, bob: 0.12 }],
      [contact, { joints: { rightArm: [-0.7, 0, -0.1], rightElbow: [0, 0, 0], leftArm: [-1.0, 0, 0.5], torso: [0.5, 0.3, 0], head: [0.2, 0, 0], rightLeg: [-0.55, 0, -0.1], weapon: [2.5, 0, 0] }, lunge: 0.5, crouch: 0.2, stretch: -0.055, wing: -0.3 }],
      [1, {}],
    ];
    return [
      [0, { joints: { rightArm: [0.8, 0, -0.5], rightElbow: [-1.3, 0, 0], leftArm: [-1.2, 0, 0.6], torso: [0.22, -0.7, 0], weapon: [2.5, 0, 0] }, crouch: 0.14 }],
      [contact, { joints: { hips: [0, 0.55, 0], rightArm: [-1.65, 0, 0.1], rightElbow: [0, 0, 0], leftArm: [-1.5, 0, 0.5], torso: [-0.32, 0.65, 0], weapon: [Math.PI, 0, 0], rightLeg: [-0.6, 0, -0.1] }, lunge: 0.62, stretch: 0.05 }],
      [1, {}],
    ];
  }
  if (id === 'zestial' || id === 'alastor') {
    if (branch === 3) return [
      [0, { joints: { leftArm: [-0.5, 0, 0.5], rightArm: [0.4, 0, -0.5], head: [0.12, 0, 0] }, crouch: 0.12, wing: -0.2 }],
      [0.22, { joints: { hips: [0, -1.0, 0], leftArm: [-2.3, 0, 0.9], rightArm: [-1.5, 0, -0.9] }, bob: 0.16, wing: 0.6 }],
      [contact, { joints: { hips: [0, Math.PI * 2, 0], leftArm: [-1.4, 0, 1.35], rightArm: [-1.4, 0, -1.35], leftElbow: [-0.1, 0, 0], rightElbow: [-0.1, 0, 0], torso: [-0.18, 0, 0], head: [-0.18, 0, 0] }, bob: 0.28, wing: 1.2, extraLift: -1.8, lunge: 0.28 }],
      [1, {}],
    ];
    return [
      [0, { joints: { leftArm: [-0.5, 0, 0.4], rightArm: [0.5, 0, -0.5], leftElbow: [-1.0, 0, 0], head: [0.1, -0.25, 0] }, crouch: 0.08 }],
      [contact, { joints: { leftArm: [branch === 2 ? -2.75 : -1.35, 0, branch === 2 ? 0.3 : 1.1], rightArm: [branch === 2 ? -1.7 : -1.4, 0, branch === 2 ? -0.55 : -1.05], leftElbow: [-0.1, 0, 0], torso: [branch === 2 ? -0.18 : 0.12, 0.3, 0], head: [-0.16, 0, 0], weapon: id === 'alastor' ? [1.4, 0, 0] : [-0.2, 0, -0.12] }, bob: branch === 2 ? 0.28 : 0.08, lunge: 0.28, wing: branch === 2 ? 0.95 : -0.2, extraLift: branch === 2 ? -1.9 : -1.25 }],
      [1, {}],
    ];
  }
  if (id === 'vox') return [
    [0, { joints: { leftArm: [-0.5, 0, 0.8], rightArm: [0.6, 0, -0.6], rightElbow: [-1.5, 0, 0], head: [0.1, -0.25, 0] }, crouch: 0.16 }],
    [contact, { joints: { hips: [0, branch === 3 ? 0.65 : 0, 0], rightArm: [branch === 2 ? -2.35 : -1.55, 0, branch === 1 ? -0.8 : -0.2], rightElbow: [branch === 2 ? -0.55 : 0, 0, 0], leftArm: [-1.2, 0, 0.8], torso: [-0.3, 0.55, -0.12], head: [-0.18, -0.2, 0], weapon: [1.5, 0, 0], rightLeg: [-0.6, 0, -0.1] }, bob: branch === 2 ? 0.25 : 0.05, lunge: 0.5, stretch: 0.055 }],
    [1, {}],
  ];
  if (id === 'pentious') return [
    [0, { joints: { rightArm: [0.3, 0, -0.5], rightElbow: [-1.3, 0, 0], leftArm: [-1.2, 0, 0.6], torso: [0.2, -0.4, 0] }, crouch: 0.15 }],
    [contact, { joints: { hips: [0, branch === 3 ? Math.PI * 2 : 0, 0], rightArm: [-1.4, 0, -0.2], rightElbow: [0, 0, 0], leftArm: [-2.4, 0, 0.45], torso: [-0.2, 0.3, 0], head: [-0.15, 0, 0], weapon: [0.8, 0, 0] }, bob: 0.12 + branch * 0.05, lunge: 0.28, stretch: 0.04 }],
    [1, {}],
  ];
  if (id === 'valentino') return [
    [0, { joints: { leftArm: [-0.4, 0, 0.9], rightArm: [0.4, 0, -0.8], torso: [0.22, -0.4, 0] }, crouch: 0.16, wing: -0.3 }],
    [contact, { joints: { hips: [0, branch === 3 ? Math.PI * 2 : 0.35, 0], leftArm: [-1.2, 0, 1.4], rightArm: [-1.5, 0, -0.65], rightElbow: [0, 0, 0], torso: [-0.3, 0.4, 0], head: [-0.18, 0, 0], weapon: [1.4, 0, 0] }, wing: 1.3, bob: branch * 0.08, lunge: 0.38, stretch: 0.065 }],
    [1, {}],
  ];
  if (id === 'velvette') return [
    [0, { joints: { rightLeg: [0.4, 0, -0.2], rightKnee: [1.1, 0, 0], rightArm: [0.3, 0, -0.5], rightElbow: [-1.4, 0, 0] }, crouch: 0.14 }],
    [contact, { joints: { hips: [0, Math.PI * 2, 0], rightLeg: [-1.25 - branch * 0.1, 0, -0.65], rightKnee: [0, 0, 0], rightArm: [-1.5, 0, -0.45], leftArm: [-0.6, 0, 1.25], torso: [-0.28, 0, 0.3], weapon: [1.45, 0, 0] }, bob: 0.18 + branch * 0.04, lunge: 0.32, stretch: 0.05 }],
    [1, {}],
  ];
  if (id === 'husk') return [
    [0, { joints: { rightArm: [0.5, 0, -0.8], rightElbow: [-1.5, 0, 0], leftArm: [-0.9, 0, 0.6], torso: [0.2, -0.5, 0] }, crouch: 0.16, wing: -0.2 }],
    [contact, { joints: { hips: [0, branch === 3 ? Math.PI * 2 : 0.55, 0], rightArm: [-1.55, 0, -0.55], rightElbow: [0, 0, 0], leftArm: [-1.0, 0, 0.9], torso: [-0.3, 0.55, 0], rightLeg: [-0.55, 0, -0.1], weapon: [-0.2, 0, -0.8] }, wing: 1.1, bob: branch === 2 ? 0.26 : 0.06, lunge: 0.45, stretch: 0.05 }],
    [1, {}],
  ];
  // Custom soul-contract cancels: seize, rising amendment, then contract slam.
  if (branch === 2) return [
    [0, { joints: { rightArm: [0.7, 0, -0.7], rightElbow: [-1.5, 0, 0], leftArm: [-1.1, 0, 0.7], torso: [0.28, -0.6, 0] }, crouch: 0.2 }],
    [contact, { joints: { rightArm: [-2.35, 0, -0.3], rightElbow: [-0.4, 0, 0], leftArm: [-1.8, 0, 0.5], torso: [-0.38, 0.5, 0], rightLeg: [-0.65, 0, -0.1], weapon: [-0.2, 0, 0] }, bob: 0.3, lunge: 0.35, stretch: 0.08 }],
    [1, {}],
  ];
  if (branch === 3) return [
    [0, { joints: { leftArm: [-2.6, 0, 0.4], rightArm: [-2.6, 0, -0.4], torso: [-0.25, 0, 0], weapon: [0, 0, 0] }, crouch: 0.14, bob: 0.12 }],
    [contact, { joints: { leftArm: [-0.8, 0, 0.25], rightArm: [-0.8, 0, -0.25], leftElbow: [-0.1, 0, 0], rightElbow: [-0.1, 0, 0], torso: [0.52, 0, 0], head: [0.2, 0, 0], rightLeg: [-0.5, 0, -0.1], weapon: [0.6, 0, 0] }, crouch: 0.24, lunge: 0.48, stretch: -0.065 }],
    [1, {}],
  ];
  return [
    [0, { joints: { rightArm: [0.85, 0, -0.65], rightElbow: [-1.5, 0, 0], leftArm: [-1.2, 0, 0.7], torso: [0.28, -0.7, 0], head: [0.08, 0.3, 0] }, crouch: 0.18 }],
    [contact, { joints: { hips: [0, 0.5, 0], rightArm: [-1.65, 0, 0.1], rightElbow: [0, 0, 0], leftArm: [-0.7, 0, 0.85], torso: [-0.35, 0.65, -0.12], rightLeg: [-0.72, 0, -0.08], leftLeg: [0.35, 0, 0.04], rightKnee: [0.15, 0, 0] }, lunge: 0.55, stretch: 0.055 }],
    [0.68, { joints: { rightArm: [-1.1, 0, -0.5], rightElbow: [-0.65, 0, 0], torso: [-0.1, 0.2, 0] }, lunge: 0.15 }],
    [1, {}],
  ];
}

function skillFrames(id: string, slot: 1 | 2 | 3): Frame[] {
  if (slot === 2) return [
    [0, { joints: { leftArm: [-0.8, 0, 0.8], rightArm: [-0.8, 0, -0.8], leftElbow: [-1.4, 0, 0], rightElbow: [-1.4, 0, 0], torso: [0.08, 0, 0], head: [-0.08, 0, 0] }, crouch: 0.04, wing: 0.3 }],
    [0.35, { joints: { leftArm: [-1.35, 0, 0.45], rightArm: [-1.35, 0, -0.45], leftElbow: [-1.65, 0, 0], rightElbow: [-1.65, 0, 0], torso: [-0.1, 0, 0] }, stretch: 0.025, wing: 0.65 }],
    [1, {}],
  ];
  if (slot === 3) return [
    [0, { joints: { torso: [0.35, 0, 0], leftArm: [-0.5, 0, 0.7], rightArm: [-0.5, 0, -0.7], leftLeg: [0.3, 0, 0.05], rightLeg: [0.3, 0, -0.05], leftKnee: [0.7, 0, 0], rightKnee: [0.7, 0, 0] }, crouch: 0.22 }],
    [0.28, { joints: { leftArm: [-2.75, 0, 0.35], rightArm: [-2.75, 0, -0.35], leftElbow: [-0.1, 0, 0], rightElbow: [-0.1, 0, 0], torso: [-0.28, 0, 0], leftLeg: [-0.4, 0, 0.08], rightLeg: [-0.4, 0, -0.08], head: [-0.25, 0, 0] }, bob: 0.5, stretch: 0.1, wing: 1.2, extraLift: -2.1 }],
    [0.55, { joints: { torso: [0.5, 0, 0], leftArm: [-1.1, 0, 0.8], rightArm: [-1.1, 0, -0.8], leftLeg: [-0.75, 0, 0.08], rightLeg: [-0.75, 0, -0.08], leftKnee: [1.1, 0, 0], rightKnee: [1.1, 0, 0] }, crouch: 0.28, stretch: -0.06, wing: -0.4 }],
    [1, {}],
  ];
  if (id === 'carmilla') return [
    [0, { joints: { leftLeg: [0.45, 0, 0.1], leftKnee: [1.1, 0, 0], leftArm: [-0.5, 0, 1.2], rightArm: [-0.5, 0, -1.2] }, crouch: 0.12 }],
    [0.375, { joints: { hips: [0, Math.PI * 2, 0], leftLeg: [-1.65, 0, 0.25], leftKnee: [0, 0, 0], torso: [-0.3, 0, 0.3], leftArm: [-0.3, 0, 1.5], rightArm: [-0.3, 0, -1.5] }, bob: 0.38, lunge: 0.45, stretch: 0.07 }],
    [1, {}],
  ];
  if (id === 'zestial' || id === 'alastor') return [
    [0, { joints: { leftArm: [-0.4, 0, 0.5], rightArm: [-0.4, 0, -0.5], leftElbow: [-1.1, 0, 0], head: [0.12, 0, 0] }, crouch: 0.06 }],
    [0.375, { joints: { leftArm: [-1.65, 0, 0.4], rightArm: [-1.65, 0, -0.4], leftElbow: [-0.15, 0, 0], rightElbow: [-0.15, 0, 0], torso: [-0.15, 0, 0], head: [-0.15, 0, 0] }, lunge: 0.22, wing: 0.75, extraLift: -1.5 }],
    [1, {}],
  ];
  return [
    [0, { joints: { rightArm: [0.55, 0, -0.65], rightElbow: [-1.3, 0, 0], leftArm: [-1.0, 0, 0.65], torso: [0.2, -0.55, 0] }, crouch: 0.14 }],
    [0.375, { joints: { rightArm: [-1.55, 0, -0.2], rightElbow: [0, 0, 0], leftArm: [-1.35, 0, 0.5], torso: [-0.25, 0.5, 0], rightLeg: [-0.5, 0, -0.1] }, lunge: 0.42, stretch: 0.045, wing: 0.55 }],
    [1, {}],
  ];
}

function locomotionPose(rig: CharacterRig, state: RigAnimationState, time: number): Pose {
  const pose = neutralPose();
  const speed = clamp01(state.move);
  const walk = time * (8.5 + state.move * 4.5);
  const stride = walk;
  const moving = state.move > 0.02 && state.grounded;
  const idle = Math.sin(time * 2.1 + (rig.hips.userData.baseY ?? 1.4));
  pose.bob = idle * 0.014;
  pose.joints.torso = [idle * 0.012, 0, idle * 0.008];
  pose.joints.head = [-idle * 0.016, Math.sin(time * 0.65) * 0.06, Math.sin(time * 1.1) * 0.012];
  pose.joints.leftElbow[0] -= 0.08 + idle * 0.025;
  pose.joints.rightElbow[0] -= 0.05 - idle * 0.02;
  if (rig.characterId === 'carmilla') {
    pose.joints.leftArm = [-0.12, 0, -0.22];
    pose.joints.rightArm = [-0.18, 0, 0.24];
    pose.joints.leftElbow = [-0.45, 0, -0.08];
    pose.joints.rightElbow = [-0.5, 0, 0.08];
    pose.joints.leftLeg[2] = -0.055; pose.joints.rightLeg[2] = 0.055;
  } else if (rig.characterId === 'zestial') {
    pose.joints.leftArm = [-0.08, 0, -0.15]; pose.joints.rightArm = [-0.12, 0, 0.16];
    pose.extraLift = -0.28;
  } else if (rig.characterId === 'alastor') {
    pose.joints.leftArm = [-0.20, 0, -0.24];
    pose.joints.leftElbow = [-0.55, 0, -0.08];
    pose.joints.rightArm = [-0.06, 0, 0.12];
  } else if (rig.characterId === 'vox') {
    // One hand rests toward the hip; the cable arm remains relaxed and clear.
    pose.joints.leftArm = [0.10, 0, -0.26];
    pose.joints.leftElbow = [-0.65, 0, 0.52];
    pose.joints.rightArm = [-0.08, 0, 0.19];
    pose.joints.weapon = [0.85, 0, -0.22];
    pose.joints.head[2] -= 0.025;
  } else if (rig.characterId === 'charlie' || rig.characterId === 'lucifer') {
    pose.joints.leftArm = [-0.10 - idle * 0.012, 0, -0.17];
    pose.joints.leftElbow = [-0.34 - idle * 0.025, 0, -0.06];
    pose.joints.rightArm = [-0.07, 0, 0.12];
    pose.joints.head[2] += 0.018;
  }
  if (moving) {
    const swing = Math.sin(stride) * (0.48 + speed * 0.34) * speed;
    const liftL = Math.max(0, -Math.sin(stride)) * speed;
    const liftR = Math.max(0, Math.sin(stride)) * speed;
    pose.joints.leftLeg = [swing, 0, 0.025];
    pose.joints.rightLeg = [-swing, 0, -0.025];
    pose.joints.leftKnee = [0.06 + liftL * 0.95, 0, 0];
    pose.joints.rightKnee = [0.06 + liftR * 0.95, 0, 0];
    pose.joints.leftArm = [-swing * 0.72, 0, 0.1];
    pose.joints.rightArm = [swing * 0.55, 0, -0.12];
    pose.joints.leftElbow = [-0.35 - Math.max(0, swing) * 0.4, 0, 0];
    pose.joints.rightElbow = [-0.45 - Math.max(0, -swing) * 0.45, 0, 0];
    pose.joints.torso = [0.11 + speed * 0.07, Math.sin(stride) * 0.08, -Math.sin(stride) * 0.025];
    pose.joints.head = [-0.08, -Math.sin(stride) * 0.05, 0];
    pose.bob = Math.abs(Math.sin(stride)) * 0.055 - 0.02;
    pose.crouch = 0.025;
    pose.extraSwing = swing * 0.8;
  }
  if (!state.grounded) {
    const rising = state.traversal || (state.verticalVelocity ?? 1) > 0;
    pose.joints.leftLeg = [rising ? -0.8 : -0.28, 0, 0.08];
    pose.joints.rightLeg = [rising ? 0.28 : -0.5, 0, -0.08];
    pose.joints.leftKnee = [rising ? 1.35 : 0.45, 0, 0];
    pose.joints.rightKnee = [rising ? 0.55 : 0.75, 0, 0];
    pose.joints.leftArm = [-0.4, 0, 0.75];
    pose.joints.rightArm = [-0.55, 0, -0.75];
    pose.joints.leftElbow = [-0.6, 0, 0]; pose.joints.rightElbow = [-0.6, 0, 0];
    pose.joints.torso = [rising ? -0.1 : 0.14, 0, 0];
    pose.extraLift = -0.75;
    pose.wing = 0.45;
  }
  return pose;
}

function actionFrames(state: RigAnimationState, id: string, demon: boolean): Frame[] | null {
  const action = state.action;
  if (action.startsWith('light')) return lightFrames(id, Math.min(5, (Number(action.slice(5)) || 0) + 1), demon);
  if (action.startsWith('branch')) return branchFrames(id, Number(action.slice(6)) || 1);
  if (action === 'heavy') return [
    [0, { joints: { rightArm: [-2.65, 0, -0.35], rightElbow: [-0.6, 0, 0], leftArm: [-2.2, 0, 0.35], leftElbow: [-0.6, 0, 0], torso: [-0.2, -0.35, 0], head: [-0.18, 0, 0] }, crouch: 0.16, stretch: 0.06 }],
    [0.44, { joints: { rightArm: [-0.72, 0, -0.12], rightElbow: [-0.05, 0, 0], leftArm: [-0.95, 0, 0.3], torso: [0.5, 0.3, 0], head: [0.2, 0, 0], leftLeg: [0.28, 0, 0.05], rightLeg: [-0.55, 0, -0.08] }, lunge: 0.4, crouch: 0.2, stretch: -0.07 }],
    [1, {}],
  ];
  if (action === 'skill') return skillFrames(id, 1);
  if (action === 'ultimate') return actionFrames({ ...state, action: 'demon' }, id, demon);
  if (action === 'defense') return [
    [0, { joints: { leftArm: [-1.15, 0, -0.35], rightArm: [-1.15, 0, 0.35], leftElbow: [-1.25, 0, 0.3], rightElbow: [-1.25, 0, -0.3], torso: [-0.08, 0, 0], head: [-0.08, 0, 0] }, crouch: 0.06, wing: 0.45, extraLift: -1.1 }],
    [0.72, { joints: { leftArm: [-1.25, 0, -0.28], rightArm: [-1.25, 0, 0.28], leftElbow: [-1.4, 0, 0.2], rightElbow: [-1.4, 0, -0.2], torso: [-0.12, 0, 0] }, crouch: 0.08, wing: 0.6, extraLift: -1.2 }],
    [1, {}],
  ];
  if (action === 'airAttack') return [
    [0, { joints: { rightArm: [-2.6, 0, -0.4], rightElbow: [-0.4, 0, 0], leftArm: [-1.4, 0, 0.8], rightLeg: [-0.8, 0, -0.1], rightKnee: [1.3, 0, 0] }, bob: 0.08 }],
    [0.45, { joints: { rightArm: [-0.85, 0, -0.2], rightElbow: [-0.1, 0, 0], leftArm: [-0.8, 0, 0.8], torso: [0.5, 0.25, 0], leftLeg: [0.4, 0, 0.1], rightLeg: [-1.25, 0, -0.1], rightKnee: [0.1, 0, 0] }, lunge: 0.3 }],
    [1, {}],
  ];
  if (action === 'skill1') return skillFrames(id, 1);
  if (action === 'skill2') return skillFrames(id, 2);
  if (action === 'skill3') return skillFrames(id, 3);
  if (action === 'dash') return [
    [0, { joints: { torso: [0.45, 0, 0], leftArm: [0.7, 0, 0.3], rightArm: [0.7, 0, -0.3], leftLeg: [-0.8, 0, 0.08], rightLeg: [0.55, 0, -0.08], leftKnee: [0.5, 0, 0], rightKnee: [0.8, 0, 0], head: [-0.25, 0, 0] }, crouch: 0.18, lunge: 0.18, stretch: 0.025 }],
    [1, { joints: { torso: [0.18, 0, 0] }, crouch: 0.04 }],
  ];
  if (action === 'hit') return [
    [0, { joints: { torso: [-0.32, -0.25, 0.14], head: [-0.25, 0.3, -0.15], leftArm: [-0.5, 0, 0.9], rightArm: [-0.3, 0, -0.7], leftLeg: [0.25, 0, 0.08], rightLeg: [-0.2, 0, -0.08] }, lunge: -0.22 }],
    [1, {}],
  ];
  if (action === 'demon') return [
    [0, { joints: { torso: [0.35, 0, 0], head: [0.3, 0, 0], leftArm: [-0.4, 0, 0.3], rightArm: [-0.4, 0, -0.3] }, crouch: 0.2, stretch: -0.05 }],
    [0.32, { joints: { torso: [-0.3, 0, 0], head: [-0.28, 0, 0], leftArm: [-1.2, 0, 1.35], rightArm: [-1.2, 0, -1.35], leftElbow: [-0.25, 0, 0], rightElbow: [-0.25, 0, 0] }, bob: 0.25, stretch: 0.09, wing: 1.1, extraLift: -1.2 }],
    [1, {}],
  ];
  if (action === 'purify') return [
    [0, { joints: { leftArm: [-1.4, 0, 0.4], rightArm: [-1.4, 0, -0.4], head: [-0.2, 0, 0] }, crouch: 0.08 }],
    [0.5, { joints: { leftArm: [-2.7, 0, 0.3], rightArm: [-2.7, 0, -0.3], leftElbow: [-0.2, 0, 0], rightElbow: [-0.2, 0, 0], head: [-0.3, 0, 0] }, bob: 0.25, wing: 0.9 }],
    [1, {}],
  ];
  if (action === 'pillar') return [
    [0, { joints: { leftArm: [-2.8, 0, 0.2], rightArm: [-2.8, 0, -0.2], head: [-0.2, 0, 0] }, bob: 0.3, wing: 1 }],
    [0.55, { joints: { leftArm: [-1.4, 0, 0.3], rightArm: [-1.4, 0, -0.3], head: [0.25, 0, 0] }, crouch: 0.2 }],
    [1, {}],
  ];
  return null;
}

export function animateCharacterRig(rig: CharacterRig, state: RigAnimationState, time: number, dt: number): void {
  const id = rig.characterId;
  const demon = state.demon;
  const locomotion = locomotionPose(rig, state, time);
  const pose = neutralPose();
  blendInto(pose, locomotion, locomotion, 1);
  const phase = state.action === 'idle' ? 1 : clamp01(state.progress);
  const frames = actionFrames(state, id, demon);
  if (frames) sample(frames, phase, locomotion, pose);

  const j = pose.joints;
  if (rig.legStyle === 'gown') {
    // A fitted mermaid gown permits poised steps, not generic high strides or deep
    // crouches that drive knees through the narrow shell and the hem below ground.
    j.leftLeg = [clamp(j.leftLeg[0], -0.12, 0.12), 0, clamp(j.leftLeg[2], -0.03, 0.03)];
    j.rightLeg = [clamp(j.rightLeg[0], -0.12, 0.12), 0, clamp(j.rightLeg[2], -0.03, 0.03)];
    j.leftKnee = [clamp(j.leftKnee[0], 0.025, 0.12), 0, 0];
    j.rightKnee = [clamp(j.rightKnee[0], 0.025, 0.12), 0, 0];
    pose.crouch = Math.min(pose.crouch, 0.055);
  } else if (rig.legStyle === 'hover') {
    // Exorcists fly rather than run: keep a gentle asymmetric trail inside the
    // A-line shell while arms, torso and wings carry the attack anticipation.
    const drift = Math.sin(time * 2.2) * 0.018;
    const trail = clamp01(state.move) * 0.035;
    j.leftLeg = [0.075 + trail + drift, 0, -0.04];
    j.rightLeg = [0.135 + trail - drift, 0, 0.04];
    j.leftKnee = [0.14 - drift, 0, 0];
    j.rightKnee = [0.21 + drift, 0, 0];
    pose.crouch = Math.min(pose.crouch, 0.06);
  }
  rig.hips.position.y = (rig.hips.userData.baseY ?? rig.hips.position.y) + pose.bob - pose.crouch;
  rig.hips.position.z = pose.lunge;
  rig.hips.rotation.set(...j.hips);
  const squash = pose.stretch + state.squash;
  rig.visual.scale.set(1 - squash * 0.38, 1 + squash, 1 - squash * 0.38);
  rig.torsoPivot.rotation.set(...j.torso);
  rig.headPivot.rotation.set(...j.head);
  rig.leftArm.rotation.set(...j.leftArm); rig.rightArm.rotation.set(...j.rightArm);
  rig.leftElbow.rotation.set(...j.leftElbow); rig.rightElbow.rotation.set(...j.rightElbow);
  rig.leftLeg.rotation.set(...j.leftLeg); rig.rightLeg.rotation.set(...j.rightLeg);
  rig.leftKnee.rotation.set(...j.leftKnee); rig.rightKnee.rotation.set(...j.rightKnee);
  rig.weapon.rotation.set(...j.weapon);
  if (rig.wristProps.length) {
    const gunPairs = [[rig.rightArm, rig.rightElbow], [rig.leftArm, rig.leftElbow], ...rig.extraArms.map((arm, index) => [arm, rig.extraElbows[index]] as const)];
    const aimPitch = state.action.startsWith('branch') || state.action === 'light3' ? -0.55 : state.action === 'idle' ? 0.18 : 0;
    rig.wristProps.forEach((gun, index) => {
      const pair = gunPairs[index];
      if (!pair) return;
      gun.rotation.x = -(pair[0].rotation.x + pair[1].rotation.x + rig.torsoPivot.rotation.x) + aimPitch;
    });
  }
  rig.extraArms.forEach((arm, index) => {
    const side = index % 2 === 0 ? -1 : 1;
    const alternate = index > 1 ? -1 : 1;
    arm.rotation.set(
      pose.extraLift + pose.extraSwing * alternate + Math.sin(time * 2.2 + index) * 0.04,
      side * pose.extraSwing * 0.25,
      side * (0.28 + pose.extraLift * -0.42),
    );
    const elbow = rig.extraElbows[index];
    if (elbow) elbow.rotation.set(-0.25 + pose.extraLift * 0.16, 0, side * 0.08);
  });
  if (rig.normalWings) {
    rig.normalWings.children.forEach((wing, index) => {
      const side = index % 2 === 0 ? -1 : 1;
      wing.rotation.y = side * (-0.18 - pose.wing * 0.42);
      wing.rotation.z = side * (0.1 + pose.wing * 0.3);
    });
  }
  if (rig.tail) {
    rig.tail.rotation.y = Math.sin(time * 2.3) * 0.18 - j.hips[1] * 0.35;
    rig.tail.rotation.x = Math.sin(time * 1.7) * 0.06 - pose.crouch * 0.4;
  }
  if (rig.idleProp) {
    const teaTime = id === 'zestial' && state.action === 'idle' && state.move < 0.05 && (time % 9) < 3.4;
    rig.idleProp.visible = teaTime || (id === 'zestial' && state.action === 'defense');
    if (teaTime) {
      const sip = Math.sin(clamp01(((time % 9) - 1.2) / 1.8) * Math.PI);
      rig.leftArm.rotation.x = mix(rig.leftArm.rotation.x, -1.25, sip);
      rig.leftElbow.rotation.x = mix(rig.leftElbow.rotation.x, -1.45, sip);
      rig.headPivot.rotation.x -= sip * 0.09;
    }
  }
  if (rig.demonGroup.visible !== demon && id !== 'npc') rig.setDemon(demon);
  for (const material of rig.materials) {
    const uniform = material.uniforms.uEmissiveStrength;
    if (uniform.value <= 0 && material.userData.baseEmissive === undefined) continue;
    const base = material.userData.baseEmissive ?? uniform.value;
    material.userData.baseEmissive = base;
    uniform.value = base * (0.9 + Math.sin(time * (demon ? 7 : 3)) * 0.12 + (frames ? Math.sin(phase * Math.PI) * 0.3 : 0));
  }
  const smoothing = 1 - Math.exp(-dt * 20);
  if (state.action === 'dead') {
    rig.visual.rotation.z += (1.42 - rig.visual.rotation.z) * Math.min(1, dt * 5);
    rig.visual.position.y += (-0.2 - rig.visual.position.y) * Math.min(1, dt * 4);
  } else {
    rig.visual.rotation.z += ((state.action === 'hurt' ? -0.1 * Math.sin(phase * Math.PI) : 0) - rig.visual.rotation.z) * smoothing;
    rig.visual.position.y += (0 - rig.visual.position.y) * smoothing;
  }
  rig.root.userData.attackPhase = phase;
  rig.root.userData.attackImpact = frames ? easeOut(clamp01((phase - 0.25) / 0.25)) * (1 - smooth((phase - 0.62) / 0.38)) : 0;
}
