import { clamp, roadCurveD1X, roadCurveD2X, roadSlopeD1Y } from './physics';
import { BiomeConfig } from './types';

export type PoliceUnitRole = 'interceptor' | 'enforcer' | 'warden';

export interface ViolationTracker {
  speedingTimer: number;
  recklessTimer: number;
  shoulderTimer: number;
  heatPoints: number;
  activeViolationLabel: string;
}

export interface ViolationStepInput {
  tracker: ViolationTracker;
  speedMs: number;
  playerX: number;
  drifting: boolean;
  boosting: boolean;
  nearMissDelta: number;
  collisionDelta: number;
  takedownDelta: number;
  roadblockSmashDelta: number;
  hasHeat: boolean;
  copClose: boolean;
  dt: number;
}

export interface ViolationStepResult {
  startedPursuit: boolean;
  triggerLabel: string;
  wantedStars: number;
  escalatedTo: number;
}

export function createViolationTracker(): ViolationTracker {
  return {
    speedingTimer: 0,
    recklessTimer: 0,
    shoulderTimer: 0,
    heatPoints: 0,
    activeViolationLabel: '',
  };
}

/**
 * Evaluates traffic violations (speeding, shoulder driving, reckless drifting/near-misses, crashes)
 * to initiate police pursuits and dynamically scale Wanted Stars (1..5) based on player performance.
 */
export function stepPoliceHeatAndViolations(input: ViolationStepInput): ViolationStepResult {
  const { tracker, dt } = input;
  const speedKph = input.speedMs * 3.6;
  let startedPursuit = false;
  let triggerLabel = '';

  const prevStars = computeWantedStarsFromHeat(tracker.heatPoints, input.hasHeat);

  // 1. Speeding violation (> 195 km/h sustained, faster trigger above 235 km/h)
  if (speedKph >= 195) {
    const rate = speedKph >= 235 ? 1.85 : 1.0;
    tracker.speedingTimer += dt * rate;
  } else {
    tracker.speedingTimer = Math.max(0, tracker.speedingTimer - dt * 1.4);
  }

  // 2. Shoulder / guardrail reckless lane violation (|x| > 8.4 at highway speed)
  if (Math.abs(input.playerX) > 8.4 && speedKph > 130) {
    tracker.shoulderTimer += dt;
  } else {
    tracker.shoulderTimer = Math.max(0, tracker.shoulderTimer - dt * 1.5);
  }

  // 3. Reckless drifting or boost weaving through traffic
  if ((input.drifting || input.boosting) && speedKph > 155) {
    tracker.recklessTimer += dt * 0.7;
  } else {
    tracker.recklessTimer = Math.max(0, tracker.recklessTimer - dt * 1.2);
  }

  if (!input.hasHeat) {
    if (input.collisionDelta > 0) {
      startedPursuit = true;
      triggerLabel = '🚨 تصادف گزارش شد — تعقیب پلیس آغاز شد!';
      tracker.heatPoints = Math.max(tracker.heatPoints, 32);
    } else if (tracker.speedingTimer >= 3.2) {
      startedPursuit = true;
      triggerLabel = '🚨 ثبت سرعت غیرمجاز — پلیس در تعقیب است!';
      tracker.heatPoints = Math.max(tracker.heatPoints, 28);
      tracker.speedingTimer = 0;
    } else if (tracker.shoulderTimer >= 2.1) {
      startedPursuit = true;
      triggerLabel = '🚨 رانندگی خطرناک در شانه جاده — تعقیب آغاز شد!';
      tracker.heatPoints = Math.max(tracker.heatPoints, 26);
      tracker.shoulderTimer = 0;
    } else if (input.nearMissDelta > 0 && tracker.recklessTimer >= 1.5) {
      startedPursuit = true;
      triggerLabel = '🚨 سبقت پرخطر شناسایی شد — تعقیب آغاز شد!';
      tracker.heatPoints = Math.max(tracker.heatPoints, 26);
      tracker.recklessTimer = 0;
    }
  }

  if (input.hasHeat || startedPursuit) {
    // Performance-based heat accumulation
    const speedHeat = speedKph > 190 ? ((speedKph - 190) / 70) * 3.8 : 0;
    const boostHeat = input.boosting ? 2.2 : 0;
    const basePursuitHeat = input.copClose ? 1.8 : 1.1;
    tracker.heatPoints +=
      (basePursuitHeat + speedHeat + boostHeat) * dt +
      input.nearMissDelta * 8 +
      input.collisionDelta * 18 +
      input.takedownDelta * 36 +
      input.roadblockSmashDelta * 40;

    // Slight cool-off only if driving calmly and no cops are close
    if (!input.copClose && speedKph < 145 && !input.boosting && input.collisionDelta === 0) {
      tracker.heatPoints = Math.max(20, tracker.heatPoints - dt * 2.4);
    }
    tracker.heatPoints = clamp(tracker.heatPoints, 0, 500);
  }

  const wantedStars = computeWantedStarsFromHeat(tracker.heatPoints, input.hasHeat || startedPursuit);
  const escalatedTo = wantedStars > prevStars && wantedStars > 1 ? wantedStars : 0;

  return {
    startedPursuit,
    triggerLabel,
    wantedStars,
    escalatedTo,
  };
}

export function computeWantedStarsFromHeat(heatPoints: number, hasHeat: boolean): number {
  if (!hasHeat && heatPoints < 20) return 0;
  if (heatPoints >= 310) return 5;
  if (heatPoints >= 210) return 4;
  if (heatPoints >= 125) return 3;
  if (heatPoints >= 65) return 2;
  return 1;
}

export function selectPoliceRoleForUnit(unitIndex: number, wantedStars: number): PoliceUnitRole {
  if (wantedStars >= 4 && unitIndex % 3 === 2) return 'warden';
  if (wantedStars >= 2 && unitIndex % 2 === 1) return 'enforcer';
  return 'interceptor';
}

export interface CopPursuitInput {
  x: number;
  z: number;
  v: number;
  vx: number;
  role: PoliceUnitRole;
  playerX: number;
  playerZ: number;
  playerSpeedMs: number;
  wantedStars: number;
  playerMaxSpeed: number;
  biome: BiomeConfig;
  aheadTrafficX: number | null;
  unitIndex: number;
  simTime: number;
  dt: number;
}

export interface CopPursuitOutput {
  x: number;
  z: number;
  v: number;
  vx: number;
  yawAngle: number;
  rollAngle: number;
  pitchAngle: number;
  isBraking: boolean;
}

/**
 * Computes realistic speed-matched police pursuit on straight highways, sharp curves,
 * and steep mountain grades, with distinct tactical behaviors per unit role.
 */
export function stepCopPursuit(input: CopPursuitInput): CopPursuitOutput {
  const { dt, biome, role } = input;
  const gap = input.z - input.playerZ; // >0 behind player, <0 ahead of player

  // Role-specific target longitudinal offset relative to player
  let desiredGap = 5.5;
  let targetLaneX = input.playerX;

  if (role === 'enforcer') {
    // Heavy SUV tries to pull alongside the player to execute a side PIT/box maneuver
    desiredGap = 0.4;
    const flankSide = input.unitIndex % 2 === 0 ? -2.35 : 2.35;
    targetLaneX = clamp(input.playerX + flankSide, -9.2, 9.2);
  } else if (role === 'warden') {
    // Armored cruiser surges ahead to slow down / brake-check the player
    desiredGap = -8.5;
    targetLaneX = clamp(input.playerX + Math.sin(input.simTime * 1.4 + input.unitIndex) * 1.8, -8.8, 8.8);
  } else {
    // Interceptor stalks closely behind and lunges into player's lane
    desiredGap = 6.2 + (input.unitIndex % 2) * 3.5;
    targetLaneX = input.playerX;
  }

  // Avoid traffic cars cleanly ahead of the cop
  if (input.aheadTrafficX !== null) {
    targetLaneX = clamp(input.aheadTrafficX + (input.x >= input.aheadTrafficX ? 3.4 : -3.4), -9.4, 9.4);
  }

  // Curve & Mountain Slope Physics Awareness
  const curveD2 = roadCurveD2X(input.z, biome.curveStrength);
  const curveD1 = roadCurveD1X(input.z, biome.curveStrength);
  const slopeGrade = clamp(roadSlopeD1Y(input.z), -0.45, 0.45) * biome.slopeStrength;

  // Match player speed dynamically + catch-up/hold delta
  const gapError = gap - desiredGap;
  const catchupDelta = clamp(gapError * 1.65, -10, 18 + input.wantedStars * 2.2);
  const curveSpeedTrim = clamp(1 - Math.abs(curveD2) * 18, 0.82, 1.0);
  const roleTopBonus = role === 'interceptor' ? 11 : role === 'warden' ? 9 : 7;
  const maxPursuitSpeed = (input.playerMaxSpeed + roleTopBonus + input.wantedStars * 2.5) * curveSpeedTrim;

  const desiredV = clamp(input.playerSpeedMs + catchupDelta, 18, maxPursuitSpeed);
  const accelRate = desiredV > input.v ? 22 + input.wantedStars * 2 : 28;
  const nextV = clamp(input.v + clamp(desiredV - input.v, -accelRate * dt, accelRate * dt), 14, maxPursuitSpeed + 6);
  const isBraking = desiredV < input.v - 3.5;

  // Lateral pursuit steering with mountain grip & curve centrifugal push
  const lateralSpeed = (role === 'interceptor' ? 8.2 : role === 'enforcer' ? 7.4 : 6.4) * clamp(biome.gripMultiplier + 0.25, 0.68, 1.15);
  const steerStep = clamp(targetLaneX - input.x, -lateralSpeed * dt, lateralSpeed * dt);
  const centrifugalPush = curveD2 * nextV * nextV * 0.025 * (1.15 - biome.gripMultiplier * 0.35);

  const nextVx = input.vx * Math.exp(-4.2 * dt);
  const nextX = clamp(input.x + steerStep + (nextVx - centrifugalPush) * dt, -9.8, 9.8);
  const nextZ = input.z - nextV * dt;

  // Visual heading, cornering lean & slope pitch
  const laneDelta = targetLaneX - input.x;
  const yawAngle = clamp(-laneDelta * 0.085 - curveD1 * 0.14, -0.34, 0.34);
  const rollAngle = clamp(laneDelta * 0.035 + curveD2 * 9.5, -0.14, 0.14);
  const pitchAngle = clamp(slopeGrade * 0.32 + (isBraking ? -0.06 : 0.02), -0.18, 0.18);

  return {
    x: nextX,
    z: nextZ,
    v: nextV,
    vx: nextVx,
    yawAngle,
    rollAngle,
    pitchAngle,
    isBraking,
  };
}
