import { useState } from 'react';
import {
  BODYKIT_OPTIONS,
  DEFAULT_GRAPHICS,
  FLAME_COLOR_OPTIONS,
  HEADLIGHT_TINT_OPTIONS,
  LIGHTING_PRESETS,
  LIVERY_OPTIONS,
  PAINT_SWATCHES,
  RIM_OPTIONS,
  SPOILER_OPTIONS,
  UNDERGLOW_OPTIONS,
  UPGRADE_ITEMS,
  VEHICLES,
} from '../game/constants';
import {
  computeHandlingModifiers,
  getEffectiveVehicleSpec,
  getUpgradeCost,
  getVehicleHandling,
  getVehicleTuning,
  getVehicleUpgrades,
} from '../game/physics';
import {
  BodyKitStyle,
  FlameColor,
  GameMode,
  GraphicsSettings,
  HandlingSettings,
  HeadlightTint,
  LiveryStyle,
  RimStyle,
  SaveData,
  SpoilerStyle,
  UnderglowColor,
  UpgradeKey,
} from '../game/types';

type GarageTab = 'style' | 'upgrades' | 'handling' | 'lighting';

interface GarageOverlayProps {
  mode: GameMode;
  save: SaveData;
  notice: string;
  onExit: () => void;
  onStartRace: () => void;
  onSelectVehicle: (id: number) => void;
  onSelectColor: (color: number) => void;
  onUpgrade: (key: UpgradeKey) => void;
  onSelectRim: (rim: RimStyle, cost: number) => void;
  onSelectSpoiler: (spoiler: SpoilerStyle, cost: number) => void;
  onSelectBodyKit: (kit: BodyKitStyle, cost: number) => void;
  onSelectUnderglow: (glow: UnderglowColor, cost: number) => void;
  onSelectHeadlightTint: (tint: HeadlightTint, cost: number) => void;
  onSelectLivery: (livery: LiveryStyle, cost: number) => void;
  onSelectFlameColor: (flame: FlameColor, cost: number) => void;
  onToggleCarbonHood: () => void;
  onUpdateHandling: (patch: Partial<HandlingSettings>) => void;
  onResetHandling: () => void;
  onUpdateGraphics: (patch: Partial<GraphicsSettings>) => void;
  onZoom: (delta: number) => void;
  onCameraPreset: (yaw: number, pitch: number, dist: number) => void;
}

const CARBON_HOOD_COST = 150;

const CAMERA_PRESETS = [
  { id: 'hero', label: 'سه‌رخ جلو', yaw: 2.48, pitch: 0.22, dist: 8.0 },
  { id: 'wheel', label: 'چرخ و فنر', yaw: 1.62, pitch: 0.1, dist: 6.4 },
  { id: 'rear', label: 'عقب و باله', yaw: 0.48, pitch: 0.24, dist: 7.4 },
  { id: 'mirror', label: 'آینه‌ها', yaw: 0.42, pitch: 0.2, dist: 4.9 },
] as const;

export function GarageOverlay({
  mode,
  save,
  notice,
  onExit,
  onStartRace,
  onSelectVehicle,
  onSelectColor,
  onUpgrade,
  onSelectRim,
  onSelectSpoiler,
  onSelectBodyKit,
  onSelectUnderglow,
  onSelectHeadlightTint,
  onSelectLivery,
  onSelectFlameColor,
  onToggleCarbonHood,
  onUpdateHandling,
  onResetHandling,
  onUpdateGraphics,
  onZoom,
  onCameraPreset,
}: GarageOverlayProps) {
  const [tab, setTab] = useState<GarageTab>('style');
  const [photoMode, setPhotoMode] = useState(false);
  const selectedId = save.selectedVehicle;
  const spec = getEffectiveVehicleSpec(save, selectedId);
  const upgrades = getVehicleUpgrades(save, selectedId);
  const tuning = getVehicleTuning(save, selectedId);
  const handling = getVehicleHandling(save, selectedId);
  const hMod = computeHandlingModifiers(handling);
  const unlocked = save.unlockedParts;

  const isPartOwned = (partId: string, cost: number) => cost <= 0 || unlocked.includes(partId);
  const hoodOwned = isPartOwned('hood_carbon', CARBON_HOOD_COST);

  const modeLabel =
    mode === 'street' ? 'مسابقه شبانه' : mode === 'endless' ? 'حالت بی‌پایان' : 'رالی ۹ کیلومتری';

  const psiHint =
    handling.tirePressure <= 28
      ? 'چسبندگی و ترمز فوق‌العاده · شتاب اولیه قوی‌تر'
      : handling.tirePressure >= 37
        ? 'سرعت نهایی بالاتر · دریفت نرم و لغزنده‌تر'
        : 'تعادل متوازن بین چسبندگی و سرعت';

  const heightCm = Math.round(handling.rideHeight * 100);

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4 select-none"
      role="dialog"
      aria-label="گاراژ سه‌بعدی و تیونینگ"
    >
      {/* Top Bar — keeps 3D turntable center completely open */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={onExit}
              className="min-h-[40px] px-3 rounded-xl bg-[#080d1b]/90 hover:bg-slate-800 border border-white/20 text-white text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap"
            >
              بازگشت
            </button>
            <div className="rounded-xl bg-[#080d1b]/88 border border-white/15 px-3 py-1.5 text-right">
              <div className="text-xs sm:text-sm font-black text-white leading-tight">
                {spec.name} <span className="text-cyan-300 font-bold">· {spec.role}</span>
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-300 tabular-nums mt-0.5">
                سرعت {Math.round(spec.maxSpeed * 3.6)} · شتاب {Math.round(spec.accel * 3)} · چسبندگی {spec.grip.toFixed(1)} · بدنه {spec.hp}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              data-testid="garage-photo-btn"
              onClick={() => setPhotoMode((v) => !v)}
              className={`min-h-[36px] px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                photoMode
                  ? 'bg-cyan-400 text-slate-950 border-cyan-300 font-black'
                  : 'bg-[#080d1b]/90 hover:bg-slate-800 border-white/20 text-cyan-200'
              }`}
            >
              {photoMode ? 'نمایش منوها' : 'حالت عکاسی'}
            </button>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="بزرگ‌نمایی"
                onClick={() => onZoom(-0.9)}
                className="w-9 h-9 rounded-lg bg-[#080d1b]/90 hover:bg-slate-800 border border-white/20 text-white text-base font-black cursor-pointer"
              >
                +
              </button>
              <button
                type="button"
                aria-label="کوچک‌نمایی"
                onClick={() => onZoom(0.9)}
                className="w-9 h-9 rounded-lg bg-[#080d1b]/90 hover:bg-slate-800 border border-white/20 text-white text-base font-black cursor-pointer"
              >
                −
              </button>
            </div>
            {!photoMode && (
              <div className="min-h-[40px] px-3 rounded-xl bg-[#080d1b]/92 border border-amber-400/40 text-amber-300 text-xs sm:text-sm font-black flex items-center tabular-nums whitespace-nowrap">
                {save.coins.toLocaleString('fa-IR')} سکه
              </div>
            )}
          </div>
        </div>

        {/* Camera Angle Presets */}
        {!photoMode && (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 pointer-events-auto flex-wrap">
              {CAMERA_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onCameraPreset(preset.yaw, preset.pitch, preset.dist)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#080d1b]/82 hover:bg-slate-800 border border-white/15 text-[11px] font-bold text-slate-200 hover:text-cyan-300 cursor-pointer whitespace-nowrap"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="hidden sm:block text-[11px] text-slate-300/90 bg-[#080d1b]/65 px-2.5 py-1 rounded-lg border border-white/10">
              برای چرخش ۳۶۰° خودرو را بکشید
            </div>
          </div>
        )}
      </div>

      {/* Bottom Studio Control Dock (hidden in Clean Photo Mode!) */}
      {!photoMode && (
      <div className="pointer-events-auto w-full max-w-[820px] mx-auto rounded-2xl bg-[#070c18]/92 border border-white/15 shadow-2xl overflow-hidden flex flex-col">
        {/* Tabs + Vehicle Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 px-3 py-1.5 border-b border-white/10 bg-[#0b1224]/92">
          <div className="flex items-center gap-1 shrink-0 overflow-x-auto" role="tablist" aria-label="بخش‌های گاراژ">
            {[
              { id: 'style' as GarageTab, label: 'ظاهر و تیونینگ' },
              { id: 'upgrades' as GarageTab, label: 'ارتقای فنی' },
              { id: 'handling' as GarageTab, label: 'هندلینگ' },
              { id: 'lighting' as GarageTab, label: 'نور و تصویر' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`px-2.5 py-1 min-h-[30px] rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  tab === item.id
                    ? 'bg-cyan-400 text-slate-950 font-black'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 overflow-x-auto flex-nowrap min-w-0">
            {VEHICLES.map((v) => {
              const active = v.id === selectedId;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onSelectVehicle(v.id)}
                  className={`px-2 py-1 min-h-[28px] rounded-lg border text-[10px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-amber-400 text-slate-950 border-amber-300 font-black'
                      : 'bg-white/5 text-slate-200 border-white/15 hover:bg-white/10'
                  }`}
                >
                  {v.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Body */}
        <div className="px-3 py-1.5 max-h-[29vh] sm:max-h-[162px] overflow-y-auto flex flex-col gap-1.5">
          {tab === 'style' && (
            <>
              {/* Paint & Carbon Hood Row */}
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] text-slate-400 font-bold ml-0.5">رنگ:</span>
                  {PAINT_SWATCHES.map((hex) => {
                    const active = hex === spec.color;
                    const cssHex = '#' + hex.toString(16).padStart(6, '0');
                    return (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`رنگ ${cssHex}`}
                        onClick={() => onSelectColor(hex)}
                        style={{ backgroundColor: cssHex }}
                        className={`w-5 h-5 sm:w-5.5 sm:h-5.5 rounded-full border-2 cursor-pointer transition-transform ${
                          active ? 'border-white scale-115 shadow-[0_0_8px_rgba(255,255,255,0.65)]' : 'border-white/30'
                        }`}
                      />
                    );
                  })}
                </div>

                {!spec.isBike && (
                  <button
                    type="button"
                    onClick={onToggleCarbonHood}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                      tuning.carbonHood
                        ? 'bg-cyan-400/20 border-cyan-300 text-cyan-200'
                        : 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    کاپوت کربن {tuning.carbonHood ? '✓' : hoodOwned ? '· باز' : `· ${CARBON_HOOD_COST}`}
                  </button>
                )}
              </div>

              {spec.isBike ? (
                <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-xs text-slate-300 text-center">
                  تیونینگ رینگ، باله، بادی‌کیت و کاپوت کربن مخصوص خودروهای چهارچرخ است. می‌توانید رنگ، ارتقای فنی و هندلینگ موتور را کامل تنظیم کنید.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-right">
                  {/* Rims */}
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 mb-0.5">رینگ اسپرت</div>
                    <div className="flex flex-wrap gap-1">
                      {RIM_OPTIONS.map((opt) => {
                        const partId = `rim_${opt.id}`;
                        const owned = isPartOwned(partId, opt.cost);
                        const active = tuning.rim === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onSelectRim(opt.id, opt.cost)}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-amber-400 text-slate-950 border-amber-300 font-black'
                                : 'bg-white/5 text-slate-200 border-white/15 hover:bg-white/10'
                            }`}
                          >
                            {opt.label} {!owned ? `(${opt.cost})` : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Spoilers */}
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 mb-0.5">باله عقب</div>
                    <div className="flex flex-wrap gap-1">
                      {SPOILER_OPTIONS.map((opt) => {
                        const partId = `spoiler_${opt.id}`;
                        const owned = isPartOwned(partId, opt.cost);
                        const active = tuning.spoiler === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onSelectSpoiler(opt.id, opt.cost)}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-amber-400 text-slate-950 border-amber-300 font-black'
                                : 'bg-white/5 text-slate-200 border-white/15 hover:bg-white/10'
                            }`}
                          >
                            {opt.label} {!owned ? `(${opt.cost})` : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Body Kit */}
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 mb-0.5">بادی‌کیت</div>
                    <div className="flex flex-wrap gap-1">
                      {BODYKIT_OPTIONS.map((opt) => {
                        const partId = `kit_${opt.id}`;
                        const owned = isPartOwned(partId, opt.cost);
                        const active = tuning.bodyKit === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onSelectBodyKit(opt.id, opt.cost)}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-amber-400 text-slate-950 border-amber-300 font-black'
                                : 'bg-white/5 text-slate-200 border-white/15 hover:bg-white/10'
                            }`}
                          >
                            {opt.label} {!owned ? `(${opt.cost})` : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Underglow */}
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 mb-0.5">نئون زیر خودرو</div>
                    <div className="flex flex-wrap gap-1">
                      {UNDERGLOW_OPTIONS.map((opt) => {
                        const partId = `glow_${opt.id}`;
                        const owned = isPartOwned(partId, opt.cost);
                        const active = tuning.underglow === opt.id;
                        const dotHex = '#' + opt.hex.toString(16).padStart(6, '0');
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onSelectUnderglow(opt.id, opt.cost)}
                            className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-cyan-400 text-slate-950 border-cyan-300 font-black'
                                : 'bg-white/5 text-slate-200 border-white/15 hover:bg-white/10'
                            }`}
                          >
                            {opt.id !== 'none' && (
                              <span
                                className="w-2 h-2 rounded-full border border-white/40"
                                style={{ backgroundColor: dotHex }}
                              />
                            )}
                            {opt.label} {!owned ? `(${opt.cost})` : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Headlight Tint */}
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 mb-0.5">رنگ چراغ جلو</div>
                    <div className="flex flex-wrap gap-1">
                      {HEADLIGHT_TINT_OPTIONS.map((opt) => {
                        const partId = `hl_${opt.id}`;
                        const owned = isPartOwned(partId, opt.cost);
                        const active = tuning.headlightTint === opt.id;
                        const dotHex = '#' + opt.hex.toString(16).padStart(6, '0');
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onSelectHeadlightTint(opt.id, opt.cost)}
                            className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-amber-400 text-slate-950 border-amber-300 font-black'
                                : 'bg-white/5 text-slate-200 border-white/15 hover:bg-white/10'
                            }`}
                          >
                            <span
                              className="w-2 h-2 rounded-full border border-white/40"
                              style={{ backgroundColor: dotHex }}
                            />
                            {opt.label} {!owned ? `(${opt.cost})` : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Livery */}
                  <div>
                    <div className="text-[10px] font-bold text-slate-400 mb-0.5">طرح بدنه (لیوری)</div>
                    <div className="flex flex-wrap gap-1">
                      {LIVERY_OPTIONS.map((opt) => {
                        const partId = `liv_${opt.id}`;
                        const owned = isPartOwned(partId, opt.cost);
                        const active = tuning.livery === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onSelectLivery(opt.id, opt.cost)}
                            className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-cyan-400 text-slate-950 border-cyan-300 font-black'
                                : 'bg-white/5 text-slate-200 border-white/15 hover:bg-white/10'
                            }`}
                          >
                            {opt.label} {!owned ? `(${opt.cost})` : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Exhaust Flame Color */}
                  <div className="sm:col-span-2">
                    <div className="text-[10px] font-bold text-slate-400 mb-0.5">رنگ شعله نیترو</div>
                    <div className="flex flex-wrap gap-1">
                      {FLAME_COLOR_OPTIONS.map((opt) => {
                        const partId = `flame_${opt.id}`;
                        const owned = isPartOwned(partId, opt.cost);
                        const active = tuning.flameColor === opt.id;
                        const dotHex = '#' + opt.hex.toString(16).padStart(6, '0');
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onSelectFlameColor(opt.id, opt.cost)}
                            className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-violet-400 text-slate-950 border-violet-300 font-black'
                                : 'bg-white/5 text-slate-200 border-white/15 hover:bg-white/10'
                            }`}
                          >
                            <span
                              className="w-2 h-2 rounded-full border border-white/40"
                              style={{ backgroundColor: dotHex }}
                            />
                            {opt.label} {!owned ? `(${opt.cost})` : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'upgrades' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {UPGRADE_ITEMS.map(({ key, label, maxLevel }) => {
                const lvl = upgrades[key];
                const isMax = lvl >= maxLevel;
                const cost = getUpgradeCost(lvl);
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={isMax}
                    onClick={() => onUpgrade(key)}
                    className={`flex flex-col justify-between p-2.5 min-h-[68px] rounded-xl border text-right text-xs font-bold transition-colors ${
                      isMax
                        ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200 cursor-default'
                        : 'bg-white/5 border-white/15 text-white hover:bg-white/10 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span>{label}</span>
                      <span className="tabular-nums text-[11px] font-black text-amber-300">
                        {isMax ? 'تکمیل' : `${cost}`}
                      </span>
                    </div>
                    <div className="flex gap-1 mt-2" aria-hidden="true">
                      {[0, 1, 2, 3].map((pip) => (
                        <span
                          key={pip}
                          className={`flex-1 h-1.5 rounded-sm ${
                            pip < lvl ? 'bg-amber-400' : 'bg-white/20'
                          }`}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'handling' && (
            <div className="flex flex-col gap-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5">
                <label className="flex flex-col gap-1 text-right">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-slate-200">مقدار فرمان‌پذیری چرخ‌ها</span>
                    <span className="text-cyan-300 tabular-nums">×{handling.steeringAngle.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.65}
                    max={1.45}
                    step={0.05}
                    value={handling.steeringAngle}
                    onChange={(e) => onUpdateHandling({ steeringAngle: parseFloat(e.target.value) })}
                    className="accent-cyan-400 w-full cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>نرم و پایدار</span>
                    <span>تیز و مسابقه‌ای</span>
                  </div>
                </label>

                <label className="flex flex-col gap-1 text-right">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-slate-200">ارتفاع خودرو</span>
                    <span className="text-cyan-300 tabular-nums" dir="ltr">
                      {heightCm > 0 ? `+${heightCm}` : heightCm} cm
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-0.22}
                    max={0.32}
                    step={0.02}
                    value={handling.rideHeight}
                    onChange={(e) => onUpdateHandling({ rideHeight: parseFloat(e.target.value) })}
                    className="accent-cyan-400 w-full cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>کف‌خواب</span>
                    <span>آفرود مرتفع</span>
                  </div>
                </label>

                <label className="flex flex-col gap-1 text-right">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-slate-200">نرمی تعلیق و فنربندی</span>
                    <span className="text-cyan-300 tabular-nums">{handling.suspensionSoftness.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.45}
                    max={1.8}
                    step={0.05}
                    value={handling.suspensionSoftness}
                    onChange={(e) =>
                      onUpdateHandling({ suspensionSoftness: parseFloat(e.target.value) })
                    }
                    className="accent-cyan-400 w-full cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>سفت و پیست</span>
                    <span>نرم و فنری</span>
                  </div>
                </label>

                <label className="flex flex-col gap-1 text-right">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-slate-200">باد لاستیک (PSI)</span>
                    <span className="text-amber-300 tabular-nums">{handling.tirePressure} PSI</span>
                  </div>
                  <input
                    type="range"
                    min={24}
                    max={42}
                    step={1}
                    value={handling.tirePressure}
                    onChange={(e) => onUpdateHandling({ tirePressure: parseInt(e.target.value, 10) })}
                    className="accent-amber-400 w-full cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>چسبندگی و ترمز</span>
                    <span>سرعت و لغزش</span>
                  </div>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/10 text-[11px]">
                <span className="text-slate-300">
                  {psiHint} · ترمز {Math.round(hMod.brakeMul * 100)}% · شتاب {Math.round(hMod.accelMul * 100)}%
                </span>
                <button
                  type="button"
                  onClick={onResetHandling}
                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 font-bold cursor-pointer"
                >
                  بازنشانی پیش‌فرض
                </button>
              </div>
            </div>
          )}

          {tab === 'lighting' && (
            <div className="flex flex-col gap-3 text-right">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {LIGHTING_PRESETS.map((preset) => {
                  const active = (save.graphics?.preset ?? DEFAULT_GRAPHICS.preset) === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        onUpdateGraphics({ preset: preset.id, exposure: preset.exposure })
                      }
                      className={`p-2.5 rounded-xl border text-right cursor-pointer transition-colors ${
                        active
                          ? 'bg-amber-400/20 border-amber-300 text-amber-100'
                          : 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-black">
                        <span>{preset.label}</span>
                        <span className="tabular-nums text-[10px] text-amber-300" dir="ltr">
                          {preset.exposure.toFixed(2)}×
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">{preset.desc}</div>
                    </button>
                  );
                })}
              </div>

              <label className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-slate-200">تنظیم زنده نورپردازی و گاما (Exposure)</span>
                  <span className="text-cyan-300 tabular-nums" dir="ltr">
                    {(save.graphics?.exposure ?? DEFAULT_GRAPHICS.exposure).toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.55}
                  step={0.02}
                  value={save.graphics?.exposure ?? DEFAULT_GRAPHICS.exposure}
                  onChange={(e) => onUpdateGraphics({ exposure: parseFloat(e.target.value) })}
                  className="accent-amber-400 w-full cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400">
                  <span>تیره و سینمایی</span>
                  <span>روشن و شارپ</span>
                </div>
              </label>
            </div>
          )}
        </div>

        {/* Footer CTA Bar */}
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-white/10 bg-[#0b1224]/95">
          <div className="text-xs font-bold text-rose-400 truncate" role="status">
            {notice}
          </div>
          <button
            type="button"
            data-start="true"
            onClick={onStartRace}
            className="min-h-[42px] px-6 sm:px-8 rounded-xl bg-red-600 hover:bg-red-500 active:scale-97 text-white font-black text-sm sm:text-base shadow-[0_6px_18px_rgba(220,38,38,0.4)] cursor-pointer whitespace-nowrap"
          >
            شروع {modeLabel}
          </button>
        </div>
      </div>
      )}
    </div>
  );
}
