import { LANE_POSITIONS } from './constants';
import { clamp, roadCurveD2X } from './physics';
import { BiomeConfig } from './types';

export interface TrafficProbe {
  x: number;
  z: number;
  v: number;
  width: number;
  length: number;
  down: boolean;
}

export interface RivalSimState {
  x: number;
  z: number;
  v: number;
  vx: number;
  angle: number;
  baseSpeed: number;
  aggression: number; // 0.7..1.25: higher aggression overtakes late & risks oversteer!
  boostTimer: number;
  targetX: number;
  cool: number;
  loseControlTimer: number;
  spinVel: number;
  isBraking: boolean;
  signalDir: -1 | 0 | 1;
}

export interface RivalStepInput {
  rival: RivalSimState;
  playerX: number;
  playerZ: number;
  playerMaxSpeed: number;
  traffic: TrafficProbe[];
  biome: BiomeConfig;
  simTime: number;
  dt: number;
  randomFn?: () => number;
}

export interface RivalHitTrafficEvent {
  trafficIndex: number;
  impactSpeed: number;
  lateralImpulse: number;
  hitX: number;
  hitZ: number;
}

export interface RivalStepResult {
  hitTraffic: RivalHitTrafficEvent | null;
  hitGuardrail: boolean;
}

/**
 * Steps a single AI rival racer with smart lane gap planning, slipstream nitro bursts,
 * cornering oversteer / loss-of-control risk, and real collision detection against traffic.
 */
export function stepRivalAI(input: RivalStepInput): RivalStepResult {
  const { rival, traffic, biome, dt } = input;
  const rng = input.randomFn ?? Math.random;
  rival.cool = Math.max(0, rival.cool - dt);

  const gapBehindPlayer = rival.z - input.playerZ; // >0 behind player
  const rubberBand = clamp(gapBehindPlayer * 0.24, -9, 13);

  // Drafting / nitro boost logic
  let drafting = false;
  for (let j = 0; j < traffic.length; j++) {
    const t = traffic[j];
    if (!t.down && Math.abs(t.x - rival.x) < 2.2 && rival.z - t.z > 4 && rival.z - t.z < 18) {
      drafting = true;
      break;
    }
  }

  if (rival.boostTimer > 0) {
    rival.boostTimer = Math.max(0, rival.boostTimer - dt);
  } else if (
    rival.loseControlTimer <= 0 &&
    ((gapBehindPlayer > 14 && rng() < dt * 0.42) || (drafting && rng() < dt * 0.55))
  ) {
    rival.boostTimer = 2.1;
  }

  // Evaluate traffic ahead across all 5 lanes to pick the cleanest high-speed gap
  let blockedInLane = false;
  let closestAheadDist = 999;
  let closestAheadSpeed = 99;
  for (let j = 0; j < traffic.length; j++) {
    const t = traffic[j];
    if (t.down) continue;
    const dz = rival.z - t.z; // >0 means traffic is ahead
    if (dz > -1.5 && dz < 26 && Math.abs(t.x - rival.x) < 2.55) {
      blockedInLane = true;
      if (dz < closestAheadDist) {
        closestAheadDist = dz;
        closestAheadSpeed = t.v;
      }
    }
  }

  if (rival.loseControlTimer <= 0 && blockedInLane) {
    // Score each lane for openness
    let bestLane = rival.targetX;
    let bestClearance = -1;
    for (let li = 0; li < LANE_POSITIONS.length; li++) {
      const lx = LANE_POSITIONS[li];
      let minClear = 42;
      for (let j = 0; j < traffic.length; j++) {
        const t = traffic[j];
        if (t.down) continue;
        if (Math.abs(t.x - lx) < 2.6) {
          const dz = rival.z - t.z;
          if (dz > -4 && dz < 42) {
            minClear = Math.min(minClear, Math.abs(dz));
          }
        }
      }
      // Slight preference for staying close to current lane if equally clear
      const score = minClear - Math.abs(lx - rival.x) * 0.35;
      if (score > bestClearance) {
        bestClearance = score;
        bestLane = lx;
      }
    }
    rival.targetX = bestLane;
  }

  // Sharp curve & wet-surface oversteer risk when pushing aggressively!
  const curveD2 = Math.abs(roadCurveD2X(rival.z, biome.curveStrength));
  const gripPenalty = 1.0 - clamp(biome.gripMultiplier, 0.5, 1.0);
  if (
    rival.loseControlTimer <= 0 &&
    rival.v > 42 &&
    (curveD2 > 0.0042 || (blockedInLane && closestAheadDist < 12 && rival.boostTimer > 0))
  ) {
    const slipRisk = (0.08 + gripPenalty * 0.28) * rival.aggression * (rival.boostTimer > 0 ? 1.55 : 1.0);
    if (rng() < slipRisk * dt) {
      rival.loseControlTimer = 0.85 + rng() * 0.55;
      rival.spinVel = (rng() < 0.5 ? -1 : 1) * (1.8 + rng() * 1.4);
      rival.vx += Math.sign(rival.spinVel) * (6.5 + rng() * 4.0);
      rival.boostTimer = 0;
    }
  }

  // Longitudinal speed & braking
  let targetV = clamp(
    rival.baseSpeed + rubberBand + (rival.boostTimer > 0 ? 12 : 0),
    26,
    input.playerMaxSpeed + 9,
  );
  rival.isBraking = false;
  if (blockedInLane && closestAheadDist < 11) {
    // Late aggressive braking if trapped behind traffic
    targetV = Math.min(targetV, closestAheadSpeed + 2);
    rival.isBraking = rival.v > targetV + 3;
  }
  if (rival.loseControlTimer > 0) {
    targetV *= 0.72;
    rival.isBraking = true;
  }

  const accelK = rival.isBraking ? 4.2 : 1.9;
  rival.v += (targetV - rival.v) * Math.min(1, dt * accelK);

  // Lateral physics & spin-out handling
  if (rival.loseControlTimer > 0) {
    rival.loseControlTimer = Math.max(0, rival.loseControlTimer - dt);
    rival.angle = clamp(rival.angle + rival.spinVel * dt, -0.78, 0.78);
    rival.spinVel *= Math.exp(-2.8 * dt);
  } else {
    const laneDiff = rival.targetX - rival.x;
    rival.signalDir = laneDiff < -0.5 ? -1 : laneDiff > 0.5 ? 1 : 0;
    const maxLat = (5.8 + rival.aggression * 1.4) * clamp(biome.gripMultiplier + 0.2, 0.7, 1.15);
    const steerVx = clamp(laneDiff * 4.5, -maxLat, maxLat);
    rival.vx += (steerVx - rival.vx) * Math.min(1, dt * 7.5);
    const targetAng = clamp(-laneDiff * 0.085, -0.26, 0.26);
    rival.angle += (targetAng - rival.angle) * Math.min(1, dt * 8.0);
  }

  rival.x += rival.vx * dt;
  rival.vx *= Math.exp(-2.5 * dt);
  rival.z -= rival.v * dt;

  // Guardrail bounce
  let hitGuardrail = false;
  if (Math.abs(rival.x) > 9.9) {
    hitGuardrail = true;
    rival.x = Math.sign(rival.x) * 9.9;
    rival.vx *= -0.52;
    rival.v *= 0.84;
    rival.angle *= -0.35;
    rival.targetX = clamp(rival.x - Math.sign(rival.x) * 3.5, -8, 8);
  }

  // Real Rival <-> Traffic collision resolution
  let hitTraffic: RivalHitTrafficEvent | null = null;
  if (rival.cool <= 0) {
    for (let j = 0; j < traffic.length; j++) {
      const t = traffic[j];
      if (t.down) continue;
      const dx = rival.x - t.x;
      const dz = rival.z - t.z;
      const hitW = t.width * 0.92;
      const hitL = t.length * 0.88;
      if (Math.abs(dx) < hitW && Math.abs(dz) < hitL) {
        const side = Math.sign(dx) || (rng() < 0.5 ? 1 : -1);
        const relSpeed = Math.abs(rival.v - t.v) + Math.abs(rival.vx) * 0.6;
        rival.cool = 0.65;
        rival.x += side * 0.9;
        rival.vx = side * clamp(6 + relSpeed * 0.25, 6, 13);
        rival.v = Math.max(16, rival.v * 0.66);
        rival.loseControlTimer = Math.max(rival.loseControlTimer, 0.75);
        rival.spinVel = side * 2.1;
        rival.boostTimer = 0;
        rival.targetX = clamp(rival.x + side * 3.5, -8, 8);
        hitTraffic = {
          trafficIndex: j,
          impactSpeed: relSpeed,
          lateralImpulse: -side * clamp(5 + relSpeed * 0.22, 5, 11),
          hitX: (rival.x + t.x) * 0.5,
          hitZ: (rival.z + t.z) * 0.5,
        };
        break;
      }
    }
  }

  return { hitTraffic, hitGuardrail };
}
