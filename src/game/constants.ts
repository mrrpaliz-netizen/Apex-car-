import {
  BiomeConfig,
  BodyKitStyle,
  FlameColor,
  GraphicsSettings,
  HandlingSettings,
  HeadlightTint,
  LightingPreset,
  LiveryStyle,
  RimStyle,
  SpoilerStyle,
  TouchSteerMode,
  UnderglowColor,
  UpgradeKey,
  VehicleBaseSpec,
  VehicleTuning,
} from './types';

export const RALLY_TARGET_METERS = 9000;

export const STREET_TARGET_METERS = 5000;

export const ZONE_THRESHOLDS = [1500, 3000, 4800, 6200, 7600] as const;

export const CHECKPOINT_DISTANCES = [0, 1500, 3000, 4800, 6200, 7600] as const;

export const LANE_POSITIONS = [-8, -4, 0, 4, 8] as const;

export const DEFAULT_HANDLING: HandlingSettings = {
  steeringAngle: 1.0,
  rideHeight: 0.0,
  suspensionSoftness: 1.15,
  tirePressure: 32,
};

export const DEFAULT_TUNING: VehicleTuning = {
  rim: 'five_spoke',
  spoiler: 'lip',
  bodyKit: 'stock',
  underglow: 'none',
  carbonHood: false,
  headlightTint: 'white',
  livery: 'stripes',
  flameColor: 'cyan',
};

export const DEFAULT_GRAPHICS: GraphicsSettings = {
  preset: 'balanced',
  exposure: 1.12,
};

export const LIGHTING_PRESETS: {
  id: LightingPreset;
  label: string;
  exposure: number;
  desc: string;
}[] = [
  { id: 'balanced', label: 'متعادل', exposure: 1.12, desc: 'تعادل رنگ و کنتراست طبیعی' },
  { id: 'cinematic', label: 'سینمایی شبانه', exposure: 0.92, desc: 'سایه‌های عمیق و نئون‌های چشمگیر' },
  { id: 'bright', label: 'روشن و شارپ', exposure: 1.38, desc: 'وضوح حداکثری زیر نور آفتاب موبایل' },
];

export const RIM_OPTIONS: { id: RimStyle; label: string; cost: number; color: number }[] = [
  { id: 'stock', label: 'فابریک', cost: 0, color: 0xc8d0dc },
  { id: 'five_spoke', label: '۵ پره اسپرت', cost: 0, color: 0xe2e8f0 },
  { id: 'mesh_gt', label: 'مش طلایی GT', cost: 120, color: 0xd4a843 },
  { id: 'turbo_fan', label: 'توربوفن', cost: 160, color: 0x262b36 },
  { id: 'deep_dish', label: 'دیپ‌دیش کروم', cost: 200, color: 0xf1f5f9 },
];

export const SPOILER_OPTIONS: { id: SpoilerStyle; label: string; cost: number }[] = [
  { id: 'none', label: 'بدون باله', cost: 0 },
  { id: 'lip', label: 'لیپ اسپرت', cost: 0 },
  { id: 'gt_wing', label: 'باله GT کربن', cost: 140 },
  { id: 'dual_race', label: 'دوبل مسابقه‌ای', cost: 220 },
];

export const BODYKIT_OPTIONS: { id: BodyKitStyle; label: string; cost: number }[] = [
  { id: 'stock', label: 'استاندارد', cost: 0 },
  { id: 'sport', label: 'اسپرت ایرودینامیک', cost: 0 },
  { id: 'widebody', label: 'وایدبادی خشن', cost: 220 },
];

export const UNDERGLOW_OPTIONS: { id: UnderglowColor; label: string; cost: number; hex: number }[] = [
  { id: 'none', label: 'خاموش', cost: 0, hex: 0x000000 },
  { id: 'cyan', label: 'فیروزه‌ای', cost: 0, hex: 0x00e5ff },
  { id: 'red', label: 'قرمز', cost: 90, hex: 0xff2a4b },
  { id: 'amber', label: 'طلایی', cost: 90, hex: 0xffb300 },
  { id: 'purple', label: 'بنفش', cost: 110, hex: 0xb042ff },
];

export const UNDERGLOW_HEX: Record<UnderglowColor, number> = {
  none: 0x000000,
  cyan: 0x00e5ff,
  red: 0xff2a4b,
  amber: 0xffb300,
  purple: 0xb042ff,
};

export const HEADLIGHT_TINT_OPTIONS: { id: HeadlightTint; label: string; cost: number; hex: number }[] = [
  { id: 'white', label: 'سفید یخی', cost: 0, hex: 0xfff6d6 },
  { id: 'amber', label: 'زرد رالی', cost: 0, hex: 0xffcb3c },
  { id: 'cyan', label: 'زنون آبی', cost: 80, hex: 0x67e8f9 },
  { id: 'purple', label: 'نئون بنفش', cost: 100, hex: 0xc084fc },
];

export const HEADLIGHT_HEX: Record<HeadlightTint, number> = {
  white: 0xfff6d6,
  amber: 0xffcb3c,
  cyan: 0x67e8f9,
  purple: 0xc084fc,
};

export const LIVERY_OPTIONS: { id: LiveryStyle; label: string; cost: number }[] = [
  { id: 'none', label: 'ساده', cost: 0 },
  { id: 'stripes', label: 'نوار دوتایی', cost: 0 },
  { id: 'side_band', label: 'خط جانبی رالی', cost: 80 },
  { id: 'rally_grid', label: 'شطرنجی GT', cost: 120 },
];

export const FLAME_COLOR_OPTIONS: { id: FlameColor; label: string; cost: number; hex: number }[] = [
  { id: 'cyan', label: 'آبی پلاسما', cost: 0, hex: 0x38d9ff },
  { id: 'orange', label: 'نارنجی آتش', cost: 0, hex: 0xff7b00 },
  { id: 'purple', label: 'بنفش توربو', cost: 70, hex: 0xc026d3 },
  { id: 'lime', label: 'سبز اسیدی', cost: 70, hex: 0x84cc16 },
];

export const FLAME_HEX: Record<FlameColor, number> = {
  cyan: 0x38d9ff,
  orange: 0xff7b00,
  purple: 0xc026d3,
  lime: 0x84cc16,
};

export const VEHICLES: VehicleBaseSpec[] = [
  {
    id: 0,
    name: 'متعادل',
    role: 'تعادل فرمان و شتاب',
    archetype: 'sedan',
    defaultColor: 0xd7362f,
    maxSpeed: 56,
    accel: 23,
    grip: 7.6,
    turn: 2.35,
    hp: 120,
  },
  {
    id: 1,
    name: 'پرقدرت',
    role: 'زره سنگین و ضربه‌گیر',
    archetype: 'offroad',
    defaultColor: 0xe8b923,
    maxSpeed: 54,
    accel: 34,
    grip: 6.8,
    turn: 2.0,
    hp: 185,
    scale: [1.1, 1.12, 1.08],
  },
  {
    id: 2,
    name: 'پرسرعت',
    role: 'بیشترین سرعت بزرگراه',
    archetype: 'supercar',
    defaultColor: 0x2456d6,
    maxSpeed: 73,
    accel: 21,
    grip: 6.2,
    turn: 2.15,
    hp: 98,
    scale: [1.0, 0.9, 1.1],
  },
  {
    id: 3,
    name: 'چابک',
    role: 'پیچش تیز کوهستان',
    archetype: 'sedan',
    defaultColor: 0x1fa39a,
    maxSpeed: 53,
    accel: 27,
    grip: 10.6,
    turn: 3.05,
    hp: 90,
    scale: [0.92, 0.98, 0.88],
  },
  {
    id: 4,
    name: 'موتور',
    role: 'شتاب انفجاری و لاین‌گیری',
    archetype: 'bike',
    defaultColor: 0xff5a1f,
    maxSpeed: 69,
    accel: 34,
    grip: 9.6,
    turn: 3.2,
    hp: 70,
    isBike: true,
  },
  {
    id: 5,
    name: 'وانت آفرود',
    role: 'بدنه مرتفع و تعادل سنگلاخ',
    archetype: 'offroad',
    defaultColor: 0x3b82f6,
    maxSpeed: 58,
    accel: 29,
    grip: 8.8,
    turn: 2.2,
    hp: 175,
    scale: [1.12, 1.1, 1.12],
  },
  {
    id: 6,
    name: 'سوپر GT',
    role: 'آیرودینامیک خشن و فوق‌سریع',
    archetype: 'supercar',
    defaultColor: 0x06b6d4,
    maxSpeed: 79,
    accel: 29,
    grip: 8.4,
    turn: 2.65,
    hp: 105,
    scale: [1.04, 0.86, 1.14],
  },
  {
    id: 7,
    name: 'ماسِل V8',
    role: 'سوپرشارژر کلاسیک و دریفت‌باز',
    archetype: 'muscle',
    defaultColor: 0xf97316,
    maxSpeed: 66,
    accel: 36,
    grip: 6.9,
    turn: 2.45,
    hp: 145,
    scale: [1.04, 0.98, 1.08],
  },
];

export const PAINT_SWATCHES = [
  0xd7362f,
  0xe8b923,
  0x2456d6,
  0x1fa39a,
  0xff5a1f,
  0x8e44ad,
  0xf2f4f8,
  0x181a20,
] as const;

export const UPGRADE_ITEMS: { key: UpgradeKey; label: string; maxLevel: number }[] = [
  { key: 'spd', label: 'موتور', maxLevel: 4 },
  { key: 'acc', label: 'شتاب', maxLevel: 4 },
  { key: 'hp', label: 'زره بدنه', maxLevel: 4 },
  { key: 'nit', label: 'نیترو', maxLevel: 4 },
];

export const BIOMES: BiomeConfig[] = [
  {
    id: 0,
    name: 'بیابان',
    weatherLabel: 'باد و گردوغبار بیابانی',
    weather: 'sandstorm',
    skyHex: 0xd9b98a,
    hemiIntensity: 0.9,
    sunIntensity: 1.05,
    sunHex: 0xffe4b8,
    isNight: false,
    fogNear: 42,
    fogFar: 155,
    groundHex: 0xc9a56b,
    gripMultiplier: 0.95,
    windForce: 2.2,
    slopeStrength: 0.55,
    curveStrength: 0.95,
  },
  {
    id: 1,
    name: 'کلان‌شهر',
    weatherLabel: 'غروب شهری و ترافیک سنگین',
    weather: 'clear',
    skyHex: 0x9cc7ea,
    hemiIntensity: 0.86,
    sunIntensity: 0.92,
    sunHex: 0xfff0d0,
    isNight: false,
    fogNear: 70,
    fogFar: 185,
    groundHex: 0x8d8f93,
    gripMultiplier: 1.0,
    windForce: 0,
    slopeStrength: 0.4,
    curveStrength: 0.9,
  },
  {
    id: 2,
    name: 'کوهستان',
    weatherLabel: 'برف و باران · شیب‌های تند',
    weather: 'snow',
    skyHex: 0x7eaac8,
    hemiIntensity: 0.82,
    sunIntensity: 0.86,
    sunHex: 0xeaf4ff,
    isNight: false,
    fogNear: 54,
    fogFar: 165,
    groundHex: 0xcbd5e1,
    gripMultiplier: 0.72,
    windForce: 3.1,
    slopeStrength: 1.35,
    curveStrength: 1.35,
  },
  {
    id: 3,
    name: 'مه شب',
    weatherLabel: 'مه غلیظ شبانه',
    weather: 'fog',
    skyHex: 0x151d33,
    hemiIntensity: 0.62,
    sunIntensity: 0.36,
    sunHex: 0x8aa0ff,
    isNight: true,
    fogNear: 26,
    fogFar: 112,
    groundHex: 0x26382a,
    gripMultiplier: 0.88,
    windForce: 0.8,
    slopeStrength: 0.75,
    curveStrength: 1.15,
  },
  {
    id: 4,
    name: 'طوفان',
    weatherLabel: 'طوفان و رعدوبرق شدید',
    weather: 'storm',
    skyHex: 0x0d1322,
    hemiIntensity: 0.56,
    sunIntensity: 0.32,
    sunHex: 0x8aa0ff,
    isNight: true,
    fogNear: 32,
    fogFar: 130,
    groundHex: 0x22352a,
    gripMultiplier: 0.64,
    windForce: 4.5,
    slopeStrength: 0.85,
    curveStrength: 1.1,
  },
  {
    id: 5,
    name: 'ساحل طلوع',
    weatherLabel: 'نسیم طلوع ساحلی',
    weather: 'clear',
    skyHex: 0xffb184,
    hemiIntensity: 0.88,
    sunIntensity: 0.94,
    sunHex: 0xffb070,
    isNight: false,
    fogNear: 75,
    fogFar: 195,
    groundHex: 0xe8cf95,
    gripMultiplier: 1.0,
    windForce: 0.4,
    slopeStrength: 0.45,
    curveStrength: 0.85,
  },
];

/** Dedicated Midnight Street Racing neon-soaked city highway biome */
export const STREET_BIOME: BiomeConfig = {
  id: 1,
  name: 'مسابقه شبانه',
  weatherLabel: 'آسفالت خیس · نئونی',
  weather: 'rain',
  skyHex: 0x0b1028,
  hemiIntensity: 0.74,
  sunIntensity: 0.48,
  sunHex: 0xa78bfa,
  isNight: true,
  fogNear: 40,
  fogFar: 158,
  groundHex: 0x161b2e,
  gripMultiplier: 0.84,
  windForce: 1.1,
  slopeStrength: 0.5,
  curveStrength: 1.12,
};

export const POWERUP_ICONS = ['❤️', '🛡️', '🔫', '💥', '⛓️', '🧲', '⚡'] as const;

export const SAVE_STORAGE_KEY = 'highway_rally_v3';

export const DEFAULT_STEER_MODE: TouchSteerMode = 'halves';
