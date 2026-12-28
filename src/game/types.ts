export type GameMode = 'rally' | 'endless' | 'street';

export type GamePhase = 'title' | 'garage' | 'playing' | 'paused' | 'gameover';

export type UpgradeKey = 'spd' | 'acc' | 'hp' | 'nit';

export type WeatherKind = 'clear' | 'sandstorm' | 'rain' | 'snow' | 'fog' | 'storm';

export type TouchSteerMode = 'halves' | 'buttons';

export type CameraMode = 'chase' | 'low' | 'hood' | 'cockpit' | 'cinema';

export type VehicleArchetype = 'sedan' | 'muscle' | 'supercar' | 'offroad' | 'bike';

export type RimStyle = 'stock' | 'five_spoke' | 'mesh_gt' | 'turbo_fan' | 'deep_dish';

export type SpoilerStyle = 'none' | 'lip' | 'gt_wing' | 'dual_race';

export type BodyKitStyle = 'stock' | 'sport' | 'widebody';

export type UnderglowColor = 'none' | 'cyan' | 'red' | 'amber' | 'purple';

export type HeadlightTint = 'white' | 'amber' | 'cyan' | 'purple';

export type LiveryStyle = 'none' | 'stripes' | 'side_band' | 'rally_grid';

export type FlameColor = 'cyan' | 'orange' | 'purple' | 'lime';

export type LightingPreset = 'balanced' | 'cinematic' | 'bright';

export interface GraphicsSettings {
  preset: LightingPreset;
  /** Renderer ACES toneMappingExposure: 0.75 (moody) .. 1.55 (bright/vivid) */
  exposure: number;
}

export interface HandlingSettings {
  /** Steering angle multiplier: 0.65 (stable) .. 1.45 (sharp) */
  steeringAngle: number;
  /** Ride height offset in meters: -0.22 (slammed) .. +0.32 (lifted) */
  rideHeight: number;
  /** Suspension softness multiplier: 0.45 (stiff track) .. 1.8 (plush/bouncy) */
  suspensionSoftness: number;
  /** Tire pressure in PSI: 24 (max grip/accel) .. 42 (drift/top speed) */
  tirePressure: number;
}

export interface VehicleTuning {
  rim: RimStyle;
  spoiler: SpoilerStyle;
  bodyKit: BodyKitStyle;
  underglow: UnderglowColor;
  carbonHood: boolean;
  headlightTint: HeadlightTint;
  livery: LiveryStyle;
  flameColor: FlameColor;
}

export interface VehicleBaseSpec {
  id: number;
  name: string;
  role: string;
  archetype?: VehicleArchetype;
  defaultColor: number;
  maxSpeed: number;
  accel: number;
  grip: number;
  turn: number;
  hp: number;
  scale?: [number, number, number];
  isBike?: boolean;
}

export interface VehicleEffectiveSpec extends VehicleBaseSpec {
  color: number;
  nitroCap: number;
  handling: HandlingSettings;
  tuning: VehicleTuning;
}

export interface UpgradeLevels {
  spd: number;
  acc: number;
  hp: number;
  nit: number;
}

export interface SaveData {
  bestRally: number;
  bestEndless: number;
  bestStreet: number;
  coins: number;
  selectedVehicle: number;
  colors: Record<number, number>;
  upgrades: Record<number, UpgradeLevels>;
  handling: Record<number, HandlingSettings>;
  tuning: Record<number, VehicleTuning>;
  unlockedParts: string[];
  steerMode: TouchSteerMode;
  graphics: GraphicsSettings;
}

export interface BiomeConfig {
  id: number;
  name: string;
  weatherLabel: string;
  weather: WeatherKind;
  skyHex: number;
  hemiIntensity: number;
  sunIntensity: number;
  sunHex: number;
  isNight: boolean;
  fogNear: number;
  fogFar: number;
  groundHex: number;
  gripMultiplier: number;
  windForce: number;
  slopeStrength: number;
  curveStrength: number;
}

export interface ActiveBuffs {
  shield: number;
  gun: number;
  ball: number;
  magnet: number;
  infNitro: number;
}

export interface HudSnapshot {
  speedKph: number;
  hp: number;
  maxHp: number;
  nitro: number;
  nitroCap: number;
  score: number;
  bestScore: number;
  coins: number;
  runCoins: number;
  distanceMeters: number;
  progressPct: number;
  zoneIndex: number;
  zoneName: string;
  weatherLabel: string;
  weather: WeatherKind;
  wantedStars: number;
  combo: number;
  bustProgress: number;
  gear: number;
  buffs: ActiveBuffs;
  popupText: string;
  popupColor: string;
  popupTick: number;
  cameraMode: CameraMode;
  isBoosting: boolean;
  isDrifting: boolean;
  isBraking: boolean;
  isSlowMo: boolean;
  slopeGrade: number;
  rpmPct: number;
  racePosition: number;
  raceTotal: number;
  mode: GameMode;
}

export interface RunSummary {
  victory: boolean;
  reason: string;
  score: number;
  isNewRecord: boolean;
  distanceMeters: number;
  runCoins: number;
  checkpointDist: number;
  checkpointName: string;
  maxWanted: number;
  takedowns: number;
  nearMisses: number;
}
