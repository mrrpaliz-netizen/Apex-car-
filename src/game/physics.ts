import {
  BIOMES,
  DEFAULT_GRAPHICS,
  DEFAULT_HANDLING,
  DEFAULT_STEER_MODE,
  DEFAULT_TUNING,
  RALLY_TARGET_METERS,
  SAVE_STORAGE_KEY,
  STREET_BIOME,
  STREET_TARGET_METERS,
  UPGRADE_ITEMS,
  VEHICLES,
  ZONE_THRESHOLDS,
} from './constants';
import {
  BiomeConfig,
  GameMode,
  GraphicsSettings,
  HandlingSettings,
  SaveData,
  UpgradeKey,
  UpgradeLevels,
  VehicleEffectiveSpec,
  VehicleTuning,
} from './types';

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function roadCurveD1X(z: number, curveScale = 1): number {
  return (0.242 * Math.cos(z * 0.011) + 0.216 * Math.cos(z * 0.027)) * curveScale;
}

export function roadCurveD2X(z: number, curveScale = 1): number {
  return (-0.00266 * Math.sin(z * 0.011) - 0.00583 * Math.sin(z * 0.027)) * curveScale;
}

export function roadSlopeD1Y(z: number): number {
  const s = Math.sin(z * 0.0045);
  return 0.114 * Math.cos(z * 0.019) + 1.287 * Math.pow(s, 12) * Math.cos(z * 0.0045);
}

export function getZoneIndex(distanceMeters: number, mode: GameMode): number {
  if (mode === 'street') return 1;
  if (mode === 'endless') {
    return Math.floor(Math.max(0, distanceMeters) / 1600) % BIOMES.length;
  }
  let idx = 0;
  for (let i = 0; i < ZONE_THRESHOLDS.length; i++) {
    if (distanceMeters >= ZONE_THRESHOLDS[i]) idx++;
  }
  return idx;
}

export function getBiomeForDistance(distanceMeters: number, mode: GameMode): BiomeConfig {
  if (mode === 'street') return STREET_BIOME;
  return BIOMES[getZoneIndex(distanceMeters, mode)];
}

export function getRouteProgressPct(distanceMeters: number, mode: GameMode): number {
  if (mode === 'rally') {
    return clamp(Math.floor((distanceMeters / RALLY_TARGET_METERS) * 100), 0, 100);
  }
  if (mode === 'street') {
    return clamp(Math.floor((distanceMeters / STREET_TARGET_METERS) * 100), 0, 100);
  }
  return Math.floor((Math.max(0, distanceMeters) % 1600) / 16);
}

export function createDefaultSaveData(): SaveData {
  return {
    bestRally: 0,
    bestEndless: 0,
    bestStreet: 0,
    coins: 0,
    selectedVehicle: 0,
    colors: {},
    upgrades: {},
    handling: {},
    tuning: {},
    unlockedParts: [],
    steerMode: DEFAULT_STEER_MODE,
    graphics: { ...DEFAULT_GRAPHICS },
  };
}

export function normalizeGraphicsSettings(g?: Partial<GraphicsSettings>): GraphicsSettings {
  const preset =
    g?.preset === 'cinematic' || g?.preset === 'bright' || g?.preset === 'balanced'
      ? g.preset
      : DEFAULT_GRAPHICS.preset;
  const exposure = clamp(g?.exposure ?? DEFAULT_GRAPHICS.exposure, 0.75, 1.55);
  return { preset, exposure };
}

export function loadSaveData(storage?: Pick<Storage, 'getItem'>): SaveData {
  const fallback = createDefaultSaveData();
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(SAVE_STORAGE_KEY) ?? storage.getItem('highway_rally_v2');
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      ...fallback,
      ...parsed,
      bestStreet: parsed.bestStreet ?? 0,
      selectedVehicle: clamp(parsed.selectedVehicle ?? 0, 0, VEHICLES.length - 1),
      colors: parsed.colors ?? {},
      upgrades: parsed.upgrades ?? {},
      handling: parsed.handling ?? {},
      tuning: parsed.tuning ?? {},
      unlockedParts: Array.isArray(parsed.unlockedParts) ? parsed.unlockedParts : [],
      steerMode: parsed.steerMode === 'buttons' ? 'buttons' : 'halves',
      graphics: normalizeGraphicsSettings(parsed.graphics),
    };
  } catch {
    return fallback;
  }
}

export function persistSaveData(data: SaveData, storage?: Pick<Storage, 'setItem'>): void {
  if (!storage) return;
  try {
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors
  }
}

export function getVehicleUpgrades(save: SaveData, vehicleId: number): UpgradeLevels {
  if (!save.upgrades[vehicleId]) {
    save.upgrades[vehicleId] = { spd: 0, acc: 0, hp: 0, nit: 0 };
  }
  return save.upgrades[vehicleId];
}

export function getVehicleHandling(save: SaveData, vehicleId: number): HandlingSettings {
  const cur = save.handling?.[vehicleId];
  return {
    steeringAngle: clamp(cur?.steeringAngle ?? DEFAULT_HANDLING.steeringAngle, 0.65, 1.45),
    rideHeight: clamp(cur?.rideHeight ?? DEFAULT_HANDLING.rideHeight, -0.22, 0.32),
    suspensionSoftness: clamp(
      cur?.suspensionSoftness ?? DEFAULT_HANDLING.suspensionSoftness,
      0.45,
      1.8,
    ),
    tirePressure: clamp(cur?.tirePressure ?? DEFAULT_HANDLING.tirePressure, 24, 42),
  };
}

export function getVehicleTuning(save: SaveData, vehicleId: number): VehicleTuning {
  const cur = save.tuning?.[vehicleId];
  return {
    rim: cur?.rim ?? DEFAULT_TUNING.rim,
    spoiler: cur?.spoiler ?? DEFAULT_TUNING.spoiler,
    bodyKit: cur?.bodyKit ?? DEFAULT_TUNING.bodyKit,
    underglow: cur?.underglow ?? DEFAULT_TUNING.underglow,
    carbonHood: cur?.carbonHood ?? DEFAULT_TUNING.carbonHood,
    headlightTint: cur?.headlightTint ?? DEFAULT_TUNING.headlightTint,
    livery: cur?.livery ?? DEFAULT_TUNING.livery,
    flameColor: cur?.flameColor ?? DEFAULT_TUNING.flameColor,
  };
}

/** Computes real physical effect multipliers derived from the 4 handling sliders */
export function computeHandlingModifiers(h: HandlingSettings): {
  topSpeedMul: number;
  accelMul: number;
  brakeMul: number;
  gripMul: number;
  turnMul: number;
  rollScale: number;
  pitchScale: number;
  springK: number;
  springDamp: number;
} {
  const psiNorm = clamp((h.tirePressure - 32) / 10, -0.8, 1.0);
  const topSpeedMul = 1 + psiNorm * 0.09;
  const accelMul = 1 - psiNorm * 0.14;
  const brakeMul = 1 - psiNorm * 0.22;
  const gripMul = 1 - psiNorm * 0.26;

  const heightGripBonus = 1 - h.rideHeight * 0.42;
  const rollScale = clamp(1 + h.rideHeight * 1.45, 0.55, 1.75) * (0.65 + h.suspensionSoftness * 0.4);
  const pitchScale = 0.72 + h.suspensionSoftness * 0.58;

  const springK = clamp(118 / Math.pow(h.suspensionSoftness, 0.75), 48, 185);
  const springDamp = clamp(9.5 / Math.pow(h.suspensionSoftness, 0.5), 4.6, 13.5);

  return {
    topSpeedMul,
    accelMul,
    brakeMul,
    gripMul: gripMul * heightGripBonus,
    turnMul: h.steeringAngle,
    rollScale,
    pitchScale,
    springK,
    springDamp,
  };
}

export function getUpgradeCost(currentLevel: number): number {
  return 100 * (currentLevel + 1);
}

export function applyVehicleUpgrade(
  save: SaveData,
  vehicleId: number,
  key: UpgradeKey,
): { ok: boolean; reason?: 'max' | 'insufficient_coins'; nextLevel: number } {
  const u = getVehicleUpgrades(save, vehicleId);
  const spec = UPGRADE_ITEMS.find((item) => item.key === key);
  const maxLvl = spec ? spec.maxLevel : 4;
  if (u[key] >= maxLvl) {
    return { ok: false, reason: 'max', nextLevel: u[key] };
  }
  const cost = getUpgradeCost(u[key]);
  if (save.coins < cost) {
    return { ok: false, reason: 'insufficient_coins', nextLevel: u[key] };
  }
  save.coins -= cost;
  u[key] += 1;
  return { ok: true, nextLevel: u[key] };
}

export function purchaseOrSelectTuningPart(
  save: SaveData,
  partId: string,
  cost: number,
): { ok: boolean; reason?: 'insufficient_coins' } {
  if (cost <= 0 || save.unlockedParts.includes(partId)) {
    return { ok: true };
  }
  if (save.coins < cost) {
    return { ok: false, reason: 'insufficient_coins' };
  }
  save.coins -= cost;
  save.unlockedParts.push(partId);
  return { ok: true };
}

export function getEffectiveVehicleSpec(save: SaveData, vehicleId: number): VehicleEffectiveSpec {
  const idx = clamp(vehicleId, 0, VEHICLES.length - 1);
  const base = VEHICLES[idx];
  const u = getVehicleUpgrades(save, idx);
  const handling = getVehicleHandling(save, idx);
  const tuning = getVehicleTuning(save, idx);
  const mod = computeHandlingModifiers(handling);

  const spoilerGrip =
    tuning.spoiler === 'dual_race' ? 0.8 : tuning.spoiler === 'gt_wing' ? 0.55 : tuning.spoiler === 'lip' ? 0.2 : 0;
  const kitGrip = tuning.bodyKit === 'widebody' ? 0.65 : tuning.bodyKit === 'sport' ? 0.25 : 0;

  return {
    ...base,
    color: save.colors[idx] ?? base.defaultColor,
    maxSpeed: (base.maxSpeed + u.spd * 3.5) * mod.topSpeedMul,
    accel: (base.accel + u.acc * 3.2) * mod.accelMul,
    grip: (base.grip + spoilerGrip + kitGrip) * mod.gripMul,
    turn: base.turn * mod.turnMul,
    hp: base.hp + u.hp * 22,
    nitroCap: 1 + u.nit * 0.25,
    handling,
    tuning,
  };
}

export interface ComboStepResult {
  pointsAwarded: number;
  nextCombo: number;
  nextComboTime: number;
}

export function calculateComboAward(
  basePoints: number,
  currentCombo: number,
  lastComboTime: number,
  nowTime: number,
  comboWindowSec = 5,
): ComboStepResult {
  const active = nowTime - lastComboTime < comboWindowSec;
  const nextCombo = active ? Math.min(10, currentCombo + 1) : 1;
  return {
    pointsAwarded: Math.round(basePoints * nextCombo),
    nextCombo,
    nextComboTime: nowTime,
  };
}

export interface PlayerStepInput {
  x: number;
  y: number;
  z: number;
  angle: number;
  yawRate?: number;
  vx: number;
  vy: number;
  vz: number;
  nitro: number;
  steerInput: number;
  drifting: boolean;
  boosting: boolean;
  braking?: boolean;
  infNitro: boolean;
  spec: VehicleEffectiveSpec;
  biome: BiomeConfig;
  windGust: number;
  dt: number;
}

export interface PlayerStepOutput {
  x: number;
  y: number;
  z: number;
  angle: number;
  yawRate: number;
  vx: number;
  vy: number;
  vz: number;
  nitro: number;
  forwardSpeed: number;
  lateralSlide: number;
  slopeGrade: number;
  distDelta: number;
  landedImpact: number;
  hitGuardrail: boolean;
  guardrailDamage: number;
}

export function stepPlayerPhysics(input: PlayerStepInput): PlayerStepOutput {
  const { dt, spec, biome } = input;
  let { x, y, z, angle, vx, vy, vz, nitro } = input;
  let yawRate = input.yawRate ?? 0;
  const braking = Boolean(input.braking);
  const fX = Math.sin(angle);
  const fZ = -Math.cos(angle);
  const rX = -fZ;
  const rZ = fX;

  let vf = vx * fX + vz * fZ;
  let vl = vx * rX + vz * rZ;

  const hMod = computeHandlingModifiers(spec.handling ?? DEFAULT_HANDLING);
  const slopeGrade = clamp(roadSlopeD1Y(z), -0.45, 0.45) * biome.slopeStrength;
  const grounded = y < 0.1;

  if (braking && grounded) {
    const brakeForce = 38 * hMod.brakeMul * clamp(biome.gripMultiplier + 0.25, 0.65, 1.25);
    vf = Math.max(8, vf - brakeForce * dt);
  } else {
    const targetMax =
      (input.boosting ? spec.maxSpeed * 1.42 : spec.maxSpeed) * (1 + slopeGrade * 0.65);
    const accelRate = spec.accel * (input.boosting ? 2.3 : 1);
    vf += clamp(targetMax - vf, -12, accelRate) * dt;
  }

  if (input.drifting && grounded) {
    vf = Math.max(10, vf - 4.2 * dt);
  }

  // Crisp sports-car steering: fast lane-weaving turn-in with smooth yaw inertia (no wheelbarrow snap, no sluggish lag)
  const absSteer = Math.abs(input.steerInput);
  const progSteer = Math.sign(input.steerInput) * Math.pow(absSteer, 1.08);
  const speedFactor = clamp(vf / 14, 0.24, 1.0);
  // Gentle high-speed stability taper so 250+ km/h dodges stay sharp and planted
  const highSpeedTaper = clamp(1.08 - vf * 0.0022, 0.86, 1.04);
  const maxAngle = input.drifting ? 0.58 : 0.42;
  const targetAngle = progSteer * maxAngle * clamp(spec.turn / 2.2, 0.78, 1.32) * highSpeedTaper;

  // Angular spring-damper yaw inertia (~0.73 damping ratio: crisp turn-in & clean self-centering, no sluggish wobble)
  const steerStiff = (input.drifting ? 34 : braking ? 56 : 52) * speedFactor;
  const steerDamp = input.drifting ? 7.2 : 10.6;
  yawRate += ((targetAngle - angle) * steerStiff - yawRate * steerDamp) * dt;
  angle += yawRate * dt;
  angle = clamp(angle, -maxAngle * 1.15, maxAngle * 1.15);

  // Snappy lateral lane-change bite paired with authentic surface grip slip
  const surfaceGrip = spec.grip * biome.gripMultiplier;
  const lateralDamp = !grounded
    ? 0.6
    : input.drifting
      ? surfaceGrip * 0.36
      : braking
        ? surfaceGrip * 2.15
        : surfaceGrip * 2.35;
  vl *= Math.exp(-lateralDamp * dt);

  // Responsive lateral carving impulse proportional to steering + speed for drift/slide feel
  if (grounded) {
    const carveAccel = progSteer * (input.drifting ? 14.0 : 20.0) * speedFactor * clamp(spec.turn / 2.15, 0.8, 1.4);
    vl += carveAccel * dt;
  }

  vx = fX * vf + rX * vl;
  vz = fZ * vf + rZ * vl;

  if (grounded) {
    const centrifugal = roadCurveD2X(z, biome.curveStrength) * vf * vf * 0.056;
    const windPush = biome.windForce * input.windGust * (spec.isBike ? 1.15 : 0.75);
    // Crisp arcade-sim direct lateral dodge authority (never neutralized by high tire grip damping!)
    const directLaneShift =
      progSteer *
      (input.drifting ? 4.2 : 6.8) *
      speedFactor *
      clamp(spec.turn / 2.1, 0.8, 1.45) *
      clamp(biome.gripMultiplier + 0.35, 0.65, 1.25);
    x += (windPush - centrifugal + directLaneShift) * dt;
  }

  x += vx * dt;
  z += vz * dt;

  let landedImpact = 0;
  if (y > 0 || vy !== 0) {
    vy -= 36 * dt;
    y += vy * dt;
    if (y <= 0) {
      y = 0;
      if (vy < -6) {
        landedImpact = Math.abs(vy);
      }
      vy = 0;
    }
  }

  let hitGuardrail = false;
  let guardrailDamage = 0;
  if (Math.abs(x) > 10.4) {
    hitGuardrail = true;
    x = Math.sign(x) * 10.4;
    guardrailDamage = Math.abs(vx) * 0.45;
    vx *= -0.42;
    angle *= -0.22;
    yawRate *= -0.28;
  }

  const nitroDelta = input.boosting
    ? -0.38
    : input.drifting && grounded && Math.abs(vl) > 3
      ? 0.27
      : braking && grounded
        ? 0.1
        : 0.048;
  nitro = input.infNitro ? spec.nitroCap : clamp(nitro + nitroDelta * dt, 0, spec.nitroCap);

  return {
    x,
    y,
    z,
    angle,
    yawRate,
    vx,
    vy,
    vz,
    nitro,
    forwardSpeed: vf,
    lateralSlide: vl,
    slopeGrade,
    distDelta: Math.max(0, -vz * dt),
    landedImpact,
    hitGuardrail,
    guardrailDamage,
  };
}

export function evaluateEndCondition(params: {
  mode: GameMode;
  distanceMeters: number;
  hp: number;
  bustProgress: number;
}): { ended: boolean; victory: boolean; reason: string } {
  if (params.mode === 'rally' && params.distanceMeters >= RALLY_TARGET_METERS) {
    return { ended: true, victory: true, reason: 'به ساحل پایان رسیدی! قهرمان رالی!' };
  }
  if (params.mode === 'street' && params.distanceMeters >= STREET_TARGET_METERS) {
    return { ended: true, victory: true, reason: 'پادشاه مسابقات خیابانی شبانه شدی!' };
  }
  if (params.hp <= 0) {
    return { ended: true, victory: false, reason: 'خودرو متلاشی شد!' };
  }
  if (params.bustProgress >= 2.5) {
    return { ended: true, victory: false, reason: 'پلیس محاصره‌ات کرد!' };
  }
  return { ended: false, victory: false, reason: '' };
}

/** Computes tachometer RPM percentage (12..100) for the active gear and forward speed (m/s). */
export function computeRpmPct(forwardSpeedMs: number, gear: number): number {
  const safeGear = Math.max(1, Math.min(6, gear));
  const gearMin = (safeGear - 1) * 11;
  const gearSpan = safeGear === 6 ? 26 : 13.5;
  const raw = (Math.max(0, forwardSpeedMs) - gearMin) / gearSpan;
  return Math.round(clamp(raw, 0.12, 1.0) * 100);
}

/** Computes 1-based race standing among player and AI rivals based on forward distance. */
export function computeRacePosition(playerDist: number, rivalDists: number[]): number {
  let rank = 1;
  for (let i = 0; i < rivalDists.length; i++) {
    if (rivalDists[i] > playerDist) rank += 1;
  }
  return rank;
}
