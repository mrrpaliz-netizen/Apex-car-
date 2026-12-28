import assert from 'node:assert/strict';
import test from 'node:test';
import { BIOMES, STREET_BIOME, VEHICLES } from './constants.ts';
import {
  applyVehicleUpgrade,
  calculateComboAward,
  computeHandlingModifiers,
  computeRacePosition,
  computeRpmPct,
  createDefaultSaveData,
  evaluateEndCondition,
  getBiomeForDistance,
  getEffectiveVehicleSpec,
  getRouteProgressPct,
  getZoneIndex,
  normalizeGraphicsSettings,
  purchaseOrSelectTuningPart,
  stepPlayerPhysics,
} from './physics.ts';

test('zone progression follows Desert -> City -> Mountain -> Night Fog -> Storm -> Beach', () => {
  assert.equal(getZoneIndex(0, 'rally'), 0);
  assert.equal(getBiomeForDistance(0, 'rally').name, 'بیابان');
  assert.equal(getZoneIndex(1500, 'rally'), 1);
  assert.equal(getBiomeForDistance(2200, 'rally').name, 'کلان‌شهر');
  assert.equal(getZoneIndex(3200, 'rally'), 2);
  assert.equal(getBiomeForDistance(3200, 'rally').weather, 'snow');
  assert.equal(getZoneIndex(5000, 'rally'), 3);
  assert.equal(getBiomeForDistance(5000, 'rally').isNight, true);
  assert.equal(getZoneIndex(6500, 'rally'), 4);
  assert.equal(getBiomeForDistance(6500, 'rally').weather, 'storm');
  assert.equal(getZoneIndex(8000, 'rally'), 5);
  assert.equal(getBiomeForDistance(8000, 'rally').name, 'ساحل طلوع');
  assert.equal(getRouteProgressPct(4500, 'rally'), 50);
  assert.equal(getRouteProgressPct(9500, 'rally'), 100);
});

test('endless mode cycles through all 6 biomes and street mode locks to neon night race', () => {
  assert.equal(getZoneIndex(0, 'endless'), 0);
  assert.equal(getZoneIndex(1600 * 6, 'endless'), 0);
  assert.equal(getZoneIndex(1600 * 2 + 10, 'endless'), 2);
  assert.equal(getBiomeForDistance(0, 'street').name, STREET_BIOME.name);
  assert.equal(getBiomeForDistance(4000, 'street').isNight, true);
  assert.equal(getRouteProgressPct(2500, 'street'), 50);
});

test('all 8 vehicles have valid effective specs and graphics settings clamp safely', () => {
  const save = createDefaultSaveData();
  assert.equal(VEHICLES.length, 8);
  for (const v of VEHICLES) {
    const spec = getEffectiveVehicleSpec(save, v.id);
    assert.ok(spec.maxSpeed > 40);
    assert.ok(spec.hp > 50);
    assert.ok(spec.tuning.headlightTint);
    assert.ok(spec.tuning.livery);
    assert.ok(spec.tuning.flameColor);
  }
  assert.equal(normalizeGraphicsSettings({ exposure: 9.9, preset: 'bright' }).exposure, 1.55);
  assert.equal(normalizeGraphicsSettings({ exposure: 0.1, preset: 'cinematic' }).exposure, 0.75);
});

test('garage upgrades deduct coins, scale specs, and enforce level 4 cap', () => {
  const save = createDefaultSaveData();
  assert.equal(applyVehicleUpgrade(save, 0, 'spd').ok, false);
  save.coins = 1000;
  const baseSpec = getEffectiveVehicleSpec(save, 0);
  for (let i = 0; i < 4; i++) {
    assert.equal(applyVehicleUpgrade(save, 0, 'spd').ok, true);
  }
  assert.equal(applyVehicleUpgrade(save, 0, 'spd').reason, 'max');
  const upgradedSpec = getEffectiveVehicleSpec(save, 0);
  assert.ok(upgradedSpec.maxSpeed > baseSpec.maxSpeed);
});

test('tuning parts unlock with coins once and handling sliders alter real physics modifiers', () => {
  const save = createDefaultSaveData();
  save.coins = 200;
  assert.equal(purchaseOrSelectTuningPart(save, 'rim_mesh_gt', 120).ok, true);
  assert.equal(save.coins, 80);
  assert.equal(purchaseOrSelectTuningPart(save, 'rim_mesh_gt', 120).ok, true);
  assert.equal(save.coins, 80);
  assert.equal(purchaseOrSelectTuningPart(save, 'kit_widebody', 220).ok, false);

  const lowPsi = computeHandlingModifiers({
    steeringAngle: 1,
    rideHeight: -0.15,
    suspensionSoftness: 1.5,
    tirePressure: 25,
  });
  const highPsi = computeHandlingModifiers({
    steeringAngle: 1,
    rideHeight: 0.25,
    suspensionSoftness: 0.6,
    tirePressure: 41,
  });
  assert.ok(lowPsi.gripMul > highPsi.gripMul);
  assert.ok(lowPsi.brakeMul > highPsi.brakeMul);
  assert.ok(highPsi.topSpeedMul > lowPsi.topSpeedMul);
  assert.ok(lowPsi.springK < highPsi.springK);
});

test('combo multiplier increments within window and caps at x10', () => {
  let combo = 1;
  let lastTime = -10;
  const first = calculateComboAward(50, combo, lastTime, 1, 5);
  assert.equal(first.nextCombo, 1);
  assert.equal(first.pointsAwarded, 50);

  combo = first.nextCombo;
  lastTime = first.nextComboTime;
  for (let i = 0; i < 15; i++) {
    const step = calculateComboAward(50, combo, lastTime, 2 + i * 0.5, 5);
    combo = step.nextCombo;
    lastTime = step.nextComboTime;
  }
  assert.equal(combo, 10);
});

test('player physics accelerates, brakes, weaves smoothly with yaw inertia, and responds to mountain grip', () => {
  const save = createDefaultSaveData();
  const spec = getEffectiveVehicleSpec(save, 0);

  const cityStep = stepPlayerPhysics({
    x: 0,
    y: 0,
    z: 0,
    angle: 0,
    yawRate: 0,
    vx: 10,
    vy: 0,
    vz: -25,
    nitro: 1,
    steerInput: 0,
    drifting: false,
    boosting: false,
    infNitro: false,
    spec,
    biome: BIOMES[1],
    windGust: 0,
    dt: 0.05,
  });

  const mountainStep = stepPlayerPhysics({
    x: 0,
    y: 0,
    z: 0,
    angle: 0,
    yawRate: 0,
    vx: 10,
    vy: 0,
    vz: -25,
    nitro: 1,
    steerInput: 0,
    drifting: false,
    boosting: false,
    infNitro: false,
    spec,
    biome: BIOMES[2],
    windGust: 0,
    dt: 0.05,
  });

  assert.ok(cityStep.forwardSpeed > 25);
  assert.ok(Math.abs(mountainStep.lateralSlide) > Math.abs(cityStep.lateralSlide));

  const brakeStep = stepPlayerPhysics({
    x: 0,
    y: 0,
    z: 0,
    angle: 0,
    yawRate: 0,
    vx: 0,
    vy: 0,
    vz: -40,
    nitro: 0.5,
    steerInput: 0,
    drifting: false,
    boosting: false,
    braking: true,
    infNitro: false,
    spec,
    biome: BIOMES[1],
    windGust: 0,
    dt: 0.2,
  });
  assert.ok(brakeStep.forwardSpeed < 40);
  assert.ok(brakeStep.nitro > 0.5);

  // Smooth lane weaving: steering builds yawRate smoothly rather than snapping full angle instantly
  const steerStart = stepPlayerPhysics({
    x: 0,
    y: 0,
    z: 0,
    angle: 0,
    yawRate: 0,
    vx: 0,
    vy: 0,
    vz: -35,
    nitro: 1,
    steerInput: 0.8,
    drifting: false,
    boosting: false,
    infNitro: false,
    spec,
    biome: BIOMES[1],
    windGust: 0,
    dt: 0.016,
  });
  assert.ok(steerStart.yawRate > 0);
  assert.ok(steerStart.angle > 0 && steerStart.angle < 0.08);

  // Rapid lane-weaving agility check: 0.3s of steering at highway speed should cleanly shift > 2.2m sideways
  let w = { ...steerStart };
  for (let i = 0; i < 18; i++) {
    w = stepPlayerPhysics({
      ...w,
      nitro: w.nitro,
      steerInput: 1,
      drifting: false,
      boosting: false,
      infNitro: false,
      spec,
      biome: BIOMES[1],
      windGust: 0,
      dt: 0.016,
    });
  }
  assert.ok(w.x > 2.2, `Expected crisp lane weave > 2.2m, got ${w.x.toFixed(2)}m`);
});

test('win and loss end conditions trigger accurately', () => {
  assert.deepEqual(
    evaluateEndCondition({ mode: 'rally', distanceMeters: 9000, hp: 50, bustProgress: 0 }),
    { ended: true, victory: true, reason: 'به ساحل پایان رسیدی! قهرمان رالی!' },
  );
  assert.equal(
    evaluateEndCondition({ mode: 'street', distanceMeters: 5000, hp: 50, bustProgress: 0 }).victory,
    true,
  );
  assert.equal(
    evaluateEndCondition({ mode: 'rally', distanceMeters: 1200, hp: 0, bustProgress: 0 }).victory,
    false,
  );
  assert.equal(
    evaluateEndCondition({ mode: 'endless', distanceMeters: 3000, hp: 80, bustProgress: 2.6 }).ended,
    true,
  );
});

test('computeRpmPct ramps cleanly per gear and computeRacePosition ranks player against AI rivals', () => {
  const lowRpm = computeRpmPct(4, 1);
  const redlineRpm = computeRpmPct(13.5, 1);
  assert.ok(lowRpm >= 12 && lowRpm < redlineRpm);
  assert.equal(redlineRpm, 100);
  assert.equal(computeRacePosition(500, [420, 480]), 1);
  assert.equal(computeRacePosition(500, [520, 480]), 2);
  assert.equal(computeRacePosition(500, [520, 610]), 3);
});
