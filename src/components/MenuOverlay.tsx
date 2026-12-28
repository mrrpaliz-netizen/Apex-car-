import { PAINT_SWATCHES, UPGRADE_ITEMS, VEHICLES } from '../game/constants';
import { getEffectiveVehicleSpec, getUpgradeCost, getVehicleUpgrades } from '../game/physics';
import { GameMode, SaveData, TouchSteerMode, UpgradeKey } from '../game/types';
import { TitleEmblem } from './TitleEmblem';

interface MenuOverlayProps {
  mode: GameMode;
  save: SaveData;
  notice: string;
  onSelectMode: (mode: GameMode) => void;
  onSelectVehicle: (id: number) => void;
  onSelectColor: (color: number) => void;
  onUpgrade: (key: UpgradeKey) => void;
  onSelectSteerMode: (steerMode: TouchSteerMode) => void;
  onOpenGarage: () => void;
  onStart: () => void;
}

export function MenuOverlay({
  mode,
  save,
  notice,
  onSelectMode,
  onSelectVehicle,
  onSelectColor,
  onUpgrade,
  onSelectSteerMode,
  onOpenGarage,
  onStart,
}: MenuOverlayProps) {
  const selectedId = save.selectedVehicle;
  const spec = getEffectiveVehicleSpec(save, selectedId);
  const upgrades = getVehicleUpgrades(save, selectedId);
  const bestScore =
    mode === 'rally' ? save.bestRally : mode === 'street' ? save.bestStreet : save.bestEndless;

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col items-center justify-center p-3 sm:p-5 overflow-y-auto bg-[radial-gradient(circle_at_50%_38%,rgba(10,16,32,0.72),rgba(5,8,16,0.92))]"
      role="dialog"
      aria-label="منوی اصلی و گاراژ"
    >
      <div className="w-full max-w-[460px] flex flex-col items-center gap-2.5 sm:gap-3 text-center my-auto">
        <TitleEmblem />

        {/* Unboxed metadata summary with clean typographic separators */}
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm font-bold text-slate-200 tabular-nums">
          <span className="text-amber-300">سکه: {save.coins.toLocaleString('fa-IR')}</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span>رکورد: {bestScore.toLocaleString('fa-IR')}</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="text-cyan-300">۵ دوربین پویا</span>
        </div>

        {/* Mode Segmented Control (3 modes including Night Street Race) */}
        <div
          className="w-full flex items-center justify-center gap-1 p-1 rounded-xl bg-slate-950/88 border border-white/15"
          role="group"
          aria-label="انتخاب حالت مسابقه"
        >
          <button
            type="button"
            onClick={() => onSelectMode('rally')}
            className={`flex-1 px-2 sm:px-3 py-2 min-h-[40px] rounded-lg text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'rally'
                ? 'bg-cyan-400 text-slate-950 font-black'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            رالی ۹ کیلومتری
          </button>
          <button
            type="button"
            onClick={() => onSelectMode('street')}
            className={`flex-1 px-2 sm:px-3 py-2 min-h-[40px] rounded-lg text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'street'
                ? 'bg-violet-400 text-slate-950 font-black shadow-[0_0_12px_rgba(167,139,250,0.45)]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            مسابقه شبانه
          </button>
          <button
            type="button"
            onClick={() => onSelectMode('endless')}
            className={`flex-1 px-2 sm:px-3 py-2 min-h-[40px] rounded-lg text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'endless'
                ? 'bg-cyan-400 text-slate-950 font-black'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            حالت بی‌پایان
          </button>
        </div>

        {/* Vehicle Selection (8 vehicles in 2 balanced 4-column rows) */}
        <div className="w-full grid grid-cols-4 gap-1.5" role="group" aria-label="انتخاب خودرو">
          {VEHICLES.map((v) => {
            const active = v.id === selectedId;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => onSelectVehicle(v.id)}
                className={`py-2 px-1 min-h-[42px] rounded-xl border text-xs font-bold transition-transform cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-amber-400 text-slate-950 border-amber-300 font-black -translate-y-0.5'
                    : 'bg-slate-900/80 text-slate-100 border-white/15 hover:border-white/35'
                }`}
              >
                {v.name}
              </button>
            );
          })}
        </div>

        {/* Quick Setup Card */}
        <div className="w-full rounded-2xl bg-[#0a0f1e]/92 border border-white/15 p-3 flex flex-col gap-2.5 shadow-xl">
          <div className="flex items-center justify-between text-xs text-slate-300 px-0.5">
            <span className="font-bold text-white">{spec.name} · {spec.role}</span>
            <span className="tabular-nums text-cyan-300">
              سرعت {Math.round(spec.maxSpeed * 3.6)} · بدنه {spec.hp}
            </span>
          </div>

          {/* Paint Swatches */}
          <div className="flex items-center justify-center gap-2 py-0.5">
            <span className="text-[11px] text-slate-400 ml-1">رنگ بدنه:</span>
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
                  className={`w-6 h-6 rounded-full border-2 transition-transform cursor-pointer ${
                    active ? 'border-white scale-115 shadow-[0_0_8px_rgba(255,255,255,0.65)]' : 'border-white/35'
                  }`}
                />
              );
            })}
          </div>

          {/* 4 Upgrades Grid */}
          <div className="grid grid-cols-2 gap-1.5">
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
                  className={`flex items-center justify-between px-2.5 py-2 min-h-[42px] rounded-xl border text-right text-xs font-bold transition-colors ${
                    isMax
                      ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200 cursor-default'
                      : 'bg-white/5 border-white/15 text-white hover:bg-white/10 cursor-pointer'
                  }`}
                >
                  <div>
                    <div>{label}</div>
                    <div className="flex gap-1 mt-1" aria-hidden="true">
                      {[0, 1, 2, 3].map((pip) => (
                        <span
                          key={pip}
                          className={`w-2.5 h-1 rounded-sm ${
                            pip < lvl ? 'bg-amber-400' : 'bg-white/20'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <span className="tabular-nums text-[11px] font-black text-amber-300">
                    {isMax ? 'تکمیل' : `${cost}`}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Touch Steer Mode Selector for Mobile Comfort */}
          <div className="flex items-center justify-between pt-1 border-t border-white/10 text-[11px]">
            <span className="text-slate-400 font-medium">کنترل لمسی موبایل:</span>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => onSelectSteerMode('halves')}
                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                  save.steerMode === 'halves'
                    ? 'bg-white/20 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                لمس دو نیمه صفحه
              </button>
              <button
                type="button"
                onClick={() => onSelectSteerMode('buttons')}
                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                  save.steerMode === 'buttons'
                    ? 'bg-white/20 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                دکمه‌های چپ و راست
              </button>
            </div>
          </div>
        </div>

        {notice && (
          <div className="text-xs font-bold text-rose-400" role="status">
            {notice}
          </div>
        )}

        {/* Primary Action Buttons */}
        <div className="w-full flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            data-garage="true"
            onClick={onOpenGarage}
            className="flex-1 min-h-[46px] px-4 py-2.5 rounded-2xl bg-slate-900/95 hover:bg-slate-800 border border-cyan-400/50 text-cyan-300 font-black text-sm shadow-lg transition-transform active:scale-97 cursor-pointer whitespace-nowrap"
          >
            گاراژ ۳بعدی و تیونینگ
          </button>
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="flex-1 min-h-[46px] px-6 py-2.5 rounded-2xl bg-red-600 hover:bg-red-500 active:scale-97 text-white font-black text-base shadow-[0_8px_24px_rgba(220,38,38,0.45)] transition-transform cursor-pointer whitespace-nowrap"
          >
            شروع مسابقه
          </button>
        </div>

        <div className="text-[11px] text-slate-400 leading-relaxed">
          A/D یا جهت‌ها: فرمان · S/↓: ترمز · Space: دریفت · W/Shift: نیترو · C: دوربین · P: توقف
        </div>
      </div>
    </div>
  );
}
