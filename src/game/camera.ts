import { clamp, roadCurveD1X, roadSlopeD1Y } from './physics';
import { BiomeConfig, CameraMode } from './types';

export interface CameraSolverInput {
  mode: CameraMode;
  phase: string;
  aspect: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerAngle: number;
  forwardSpeed: number;
  rideHeight: number;
  heave: number;
  pitch: number;
  smoothCamX: number;
  smoothSlopePitch: number;
  smoothCinemaPhase: number;
  shakeX: number;
  shakeY: number;
  biome: BiomeConfig;
  simTime: number;
  isBoosting: boolean;
  hasCops: boolean;
  dt: number;
}

export interface CameraSolverOutput {
  posX: number;
  posY: number;
  posZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  rollZ: number;
  nextSmoothCamX: number;
  nextSmoothSlopePitch: number;
  nextSmoothCinemaPhase: number;
}

/**
 * Computes smoothed slope-aware and curve-aware camera framing across all 5 camera modes.
 * Specifically improves 3rd-person ('chase', 'low', 'cinema') uphill/downhill visibility by
 * sampling road grade both under the car and 18m ahead, preventing crest occlusion or sky-staring.
 */
export function solveDynamicCamera(input: CameraSolverInput): CameraSolverOutput {
  const { dt, mode, phase, biome } = input;
  const isNarrow = input.aspect < 0.85;
  const safeDt = Math.max(0, dt);

  // Sample current slope and look-ahead slope for smooth crest/valley anticipation
  const slopeNow = clamp(roadSlopeD1Y(input.playerZ), -0.45, 0.45) * biome.slopeStrength;
  const slopeAhead = clamp(roadSlopeD1Y(input.playerZ - 18), -0.45, 0.45) * biome.slopeStrength;
  const blendedSlope = slopeNow * 0.55 + slopeAhead * 0.45;

  const slopeAlpha = 1 - Math.exp(-5.5 * safeDt);
  const nextSmoothSlopePitch =
    input.smoothSlopePitch + (blendedSlope - input.smoothSlopePitch) * slopeAlpha;

  const curveLead = roadCurveD1X(input.playerZ - 16, biome.curveStrength);

  const followWeight = mode === 'chase' ? 0.56 : mode === 'low' ? 0.82 : 0.96;
  const targetCamX = input.playerX * followWeight - curveLead * (mode === 'chase' ? 3.8 : 2.2);
  const camXAlpha = 1 - Math.exp(-8.5 * safeDt);
  const nextSmoothCamX = input.smoothCamX + (targetCamX - input.smoothCamX) * camXAlpha;

  const speedNorm = clamp((input.forwardSpeed - 22) / 55, 0, 1);
  const nextSmoothCinemaPhase =
    input.smoothCinemaPhase + safeDt * (input.hasCops ? 0.62 : 0.44);

  if (mode === 'hood' && phase === 'playing') {
    return {
      posX: input.playerX + input.shakeX * 0.25,
      posY: 2.1 + input.playerY + input.rideHeight + input.shakeY * 0.25,
      posZ: input.playerZ - 0.55,
      lookX: input.playerX + Math.sin(input.playerAngle) * 28 + curveLead * 8,
      lookY: 1.5 + nextSmoothSlopePitch * 22 + input.playerY * 0.6,
      lookZ: input.playerZ - 32,
      rollZ: -input.playerAngle * 0.08,
      nextSmoothCamX,
      nextSmoothSlopePitch,
      nextSmoothCinemaPhase,
    };
  }

  if (mode === 'cockpit' && phase === 'playing') {
    return {
      posX: input.playerX + input.shakeX * 0.16,
      posY: 2.38 + input.playerY + input.rideHeight + input.heave * 0.65 + input.shakeY * 0.16,
      posZ: input.playerZ + 1.95,
      lookX: input.playerX + Math.sin(input.playerAngle) * 22 + curveLead * 6,
      lookY: 1.15 + nextSmoothSlopePitch * 18 + input.playerY * 0.5 + input.pitch * 3.0,
      lookZ: input.playerZ - 22,
      rollZ: -input.playerAngle * 0.09,
      nextSmoothCamX,
      nextSmoothSlopePitch,
      nextSmoothCinemaPhase,
    };
  }

  if (mode === 'cinema' && phase === 'playing') {
    // Cinematic sweeping 3rd-person orbit: transitions smoothly from left-rear flank to right-rear flank,
    // dips low on speed/boost, and tilts along uphill/downhill grades so road horizon stays framed!
    const sweep = Math.sin(nextSmoothCinemaPhase);
    const orbitWeight = isNarrow ? 3.2 : 4.8;
    const sideOffset = sweep * orbitWeight + curveLead * 3.2;
    const backDist = (isNarrow ? 10.4 : 7.8) + (input.isBoosting ? 1.1 : 0) - speedNorm * 0.6;
    const uphillLift = nextSmoothSlopePitch > 0 ? nextSmoothSlopePitch * 4.2 : nextSmoothSlopePitch * 2.4;
    const camHeight =
      (isNarrow ? 3.65 : 2.9) + uphillLift - speedNorm * 0.35 + input.playerY * 0.55;
    const lookHeight = 1.1 + nextSmoothSlopePitch * 10.5 + input.playerY * 0.38;

    return {
      posX: nextSmoothCamX + sideOffset + input.shakeX * 0.38,
      posY: Math.max(1.4, camHeight + input.shakeY * 0.28),
      posZ: input.playerZ + backDist,
      lookX: input.playerX * 0.94 + curveLead * 5.0,
      lookY: lookHeight,
      lookZ: input.playerZ - 8.5,
      rollZ: -input.playerAngle * 0.065 - sweep * 0.035,
      nextSmoothCamX,
      nextSmoothSlopePitch,
      nextSmoothCinemaPhase,
    };
  }

  if (mode === 'low' && phase === 'playing') {
    // Dynamic 3rd-person low chase: automatically elevates and pitches down on steep downhills,
    // and tilts sightline up on steep climbs while keeping wheels & coil springs visible.
    const downhillLift = nextSmoothSlopePitch < 0 ? -nextSmoothSlopePitch * 4.8 : nextSmoothSlopePitch * 2.2;
    const camHeight = 2.75 + downhillLift + input.playerY * 0.5;
    const backDist = 8.9 + (input.isBoosting ? 0.85 : 0);
    const lookHeight = 1.05 + nextSmoothSlopePitch * 13.5 + input.playerY * 0.35;

    return {
      posX: nextSmoothCamX + input.shakeX * 0.48,
      posY: Math.max(1.5, camHeight + input.shakeY * 0.34),
      posZ: input.playerZ + backDist,
      lookX: input.playerX * 0.92 + curveLead * 4.5,
      lookY: lookHeight,
      lookZ: input.playerZ - 15,
      rollZ: -input.playerAngle * 0.065 - curveLead * 0.03,
      nextSmoothCamX,
      nextSmoothSlopePitch,
      nextSmoothCinemaPhase,
    };
  }

  // Default 3rd-person 'chase' view: responsive to uphill/downhill grades & highway bends
  // Lowered slightly from static 24.5m -> dynamic 18.5..24m depending on slope & boost for richer 3D depth!
  const boostPull = input.isBoosting ? 1.4 : 0;
  const slopeCamY =
    nextSmoothSlopePitch > 0
      ? nextSmoothSlopePitch * 14.5
      : nextSmoothSlopePitch * 8.5;
  const baseHeight = isNarrow ? 21.5 : 19.2;
  const baseBack = (isNarrow ? 18.8 : 16.8) + boostPull;
  const lookAheadY = nextSmoothSlopePitch * 19.0 + input.playerY * 0.3;

  return {
    posX: nextSmoothCamX + input.shakeX,
    posY: clamp(baseHeight + slopeCamY + input.playerY * 0.4 + input.shakeY, 12.5, 29.0),
    posZ: input.playerZ + baseBack,
    lookX: nextSmoothCamX * 0.96 + curveLead * 4.0,
    lookY: lookAheadY,
    lookZ: input.playerZ - 15,
    rollZ: -input.playerAngle * 0.048 - curveLead * 0.022,
    nextSmoothCamX,
    nextSmoothSlopePitch,
    nextSmoothCinemaPhase,
  };
}
