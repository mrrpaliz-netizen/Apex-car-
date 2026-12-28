import assert from 'node:assert/strict';
import test from 'node:test';
import { solveDynamicCamera } from './camera.ts';
import {
  computeWantedStarsFromHeat,
  createViolationTracker,
  selectPoliceRoleForUnit,
  stepCopPursuit,
  stepPoliceHeatAndViolations,
} from './chase.ts';
import { BIOMES } from './constants.ts';
import { RivalSimState, stepRivalAI } from './rivals.ts';

test('violation tracker detects sustained speeding and escalates wanted stars with performance', () => {
  const tracker = createViolationTracker();
  let res = stepPoliceHeatAndViolations({
    tracker,
    speedMs: 62, // 223 km/h
    playerX: 0,
    drifting: false,
    boosting: false,
    nearMissDelta: 0,
    collisionDelta: 0,
    takedownDelta: 0,
    roadblockSmashDelta: 0,
    hasHeat: false,
    copClose: false,
    dt: 2.0,
  });
  assert.equal(res.startedPursuit, false);

  res = stepPoliceHeatAndViolations({
    tracker,
    speedMs: 68, // 245 km/h
    playerX: 0,
    drifting: false,
    boosting: true,
    nearMissDelta: 0,
    collisionDelta: 0,
    takedownDelta: 0,
    roadblockSmashDelta: 0,
    hasHeat: false,
    copClose: false,
    dt: 1.5,
  });
  assert.equal(res.startedPursuit, true);
  assert.ok(res.wantedStars >= 1);
  assert.ok(res.triggerLabel.length > 0);

  // Takedowns & roadblock smash accelerate stars rapidly
  const escalated = stepPoliceHeatAndViolations({
    tracker,
    speedMs: 65,
    playerX: 0,
    drifting: false,
    boosting: true,
    nearMissDelta: 2,
    collisionDelta: 0,
    takedownDelta: 2,
    roadblockSmashDelta: 1,
    hasHeat: true,
    copClose: true,
    dt: 1.0,
  });
  assert.ok(escalated.wantedStars >= 3);
  assert.equal(computeWantedStarsFromHeat(350, true), 5);
});

test('cop pursuit matches player speed and differentiates unit roles on mountain curves', () => {
  assert.equal(selectPoliceRoleForUnit(0, 1), 'interceptor');
  assert.equal(selectPoliceRoleForUnit(1, 2), 'enforcer');
  assert.equal(selectPoliceRoleForUnit(2, 4), 'warden');

  const mountain = BIOMES[2];
  const interceptor = stepCopPursuit({
    x: 4,
    z: -95,
    v: 25,
    vx: 0,
    role: 'interceptor',
    playerX: 0,
    playerZ: -110,
    playerSpeedMs: 52,
    wantedStars: 3,
    playerMaxSpeed: 65,
    biome: mountain,
    aheadTrafficX: null,
    unitIndex: 0,
    simTime: 10,
    dt: 0.25,
  });
  assert.ok(interceptor.v > 25, 'interceptor accelerates to match fast player');
  assert.ok(interceptor.x < 4, 'interceptor steers toward player lane');

  const enforcer = stepCopPursuit({
    x: 0,
    z: -110,
    v: 50,
    vx: 0,
    role: 'enforcer',
    playerX: 0,
    playerZ: -110,
    playerSpeedMs: 50,
    wantedStars: 3,
    playerMaxSpeed: 65,
    biome: mountain,
    aheadTrafficX: null,
    unitIndex: 1,
    simTime: 10,
    dt: 0.25,
  });
  assert.ok(Math.abs(enforcer.x) > 0.5, 'enforcer moves to flank side for PIT maneuver');
});

test('dynamic 3rd-person cameras adapt height and pitch smoothly for uphill, downhill, and cinema modes', () => {
  const mountain = BIOMES[2];
  // Find an uphill Z and a downhill Z on the roadSlopeD1Y curve
  const uphill = solveDynamicCamera({
    mode: 'low',
    phase: 'playing',
    aspect: 16 / 9,
    playerX: 0,
    playerY: 0,
    playerZ: 0, // cos(0) = 1 -> steep uphill
    playerAngle: 0,
    forwardSpeed: 48,
    rideHeight: 0,
    heave: 0,
    pitch: 0,
    smoothCamX: 0,
    smoothSlopePitch: 0.28,
    smoothCinemaPhase: 0,
    shakeX: 0,
    shakeY: 0,
    biome: mountain,
    simTime: 2,
    isBoosting: false,
    hasCops: false,
    dt: 0.05,
  });
  const downhill = solveDynamicCamera({
    mode: 'low',
    phase: 'playing',
    aspect: 16 / 9,
    playerX: 0,
    playerY: 0,
    playerZ: -165, // negative slope region
    playerAngle: 0,
    forwardSpeed: 48,
    rideHeight: 0,
    heave: 0,
    pitch: 0,
    smoothCamX: 0,
    smoothSlopePitch: -0.25,
    smoothCinemaPhase: 0,
    shakeX: 0,
    shakeY: 0,
    biome: mountain,
    simTime: 2,
    isBoosting: false,
    hasCops: false,
    dt: 0.05,
  });
  assert.ok(uphill.lookY > downhill.lookY, 'uphill camera aims higher than downhill camera');
  assert.ok(downhill.posY > 3.0, 'downhill camera lifts slightly above deck for forward visibility');

  const cinemaA = solveDynamicCamera({
    mode: 'cinema',
    phase: 'playing',
    aspect: 16 / 9,
    playerX: 2,
    playerY: 0,
    playerZ: -100,
    playerAngle: 0.1,
    forwardSpeed: 55,
    rideHeight: 0,
    heave: 0,
    pitch: 0,
    smoothCamX: 0,
    smoothSlopePitch: 0,
    smoothCinemaPhase: 0,
    shakeX: 0,
    shakeY: 0,
    biome: BIOMES[1],
    simTime: 1,
    isBoosting: true,
    hasCops: true,
    dt: 0.5,
  });
  assert.ok(cinemaA.nextSmoothCinemaPhase > 0);
  assert.ok(cinemaA.posZ > -100);
});

test('rival AI steers into open lane gaps and triggers real collision when losing control into traffic', () => {
  const rival: RivalSimState = {
    x: 0,
    z: -100,
    v: 52,
    vx: 0,
    angle: 0,
    baseSpeed: 49,
    aggression: 1.15,
    boostTimer: 0,
    targetX: 0,
    cool: 0,
    loseControlTimer: 0,
    spinVel: 0,
    isBraking: false,
    signalDir: 0,
  };

  // Traffic blocking center lane x=0 ahead; rival should pick an open adjacent lane
  const clearStep = stepRivalAI({
    rival,
    playerX: -4,
    playerZ: -105,
    playerMaxSpeed: 65,
    traffic: [{ x: 0, z: -114, v: 20, width: 1.9, length: 3.8, down: false }],
    biome: BIOMES[1],
    simTime: 5,
    dt: 0.05,
    randomFn: () => 0.99, // suppress random slip
  });
  assert.equal(clearStep.hitTraffic, null);
  assert.notEqual(rival.targetX, 0, 'rival picks open lane away from traffic');

  // Force overlap to verify real rival <-> traffic collision impulse
  rival.x = 4;
  rival.z = -120;
  rival.v = 54;
  rival.cool = 0;
  const hitStep = stepRivalAI({
    rival,
    playerX: -4,
    playerZ: -115,
    playerMaxSpeed: 65,
    traffic: [{ x: 4.3, z: -120.5, v: 20, width: 1.9, length: 3.8, down: false }],
    biome: BIOMES[1],
    simTime: 5.1,
    dt: 0.016,
    randomFn: () => 0.99,
  });
  assert.ok(hitStep.hitTraffic !== null, 'rival detects collision with traffic');
  assert.equal(hitStep.hitTraffic!.trafficIndex, 0);
  assert.ok(rival.loseControlTimer > 0, 'rival destabilizes after impact');
  assert.ok(rival.v < 54, 'rival loses forward speed on impact');
});
