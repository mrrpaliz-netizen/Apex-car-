import { useEffect, useRef, useState } from 'react';
import { HudSnapshot, TouchSteerMode } from '../game/types';

interface HudOverlayProps {
  hud: HudSnapshot;
  muted: boolean;
  steerMode: TouchSteerMode;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onSteerButton: (dir: number) => void;
  onDriftHold: (active: boolean) => void;
  onNitroHold: (active: boolean) => void;
  onBrakeHold: (active: boolean) => void;
}

const CAMERA_LABEL: Record<HudSnapshot['cameraMode'], string> = {
  chase: 'تعقیب',
  low: 'نزدیک',
  hood: 'کاپوت',
  cockpit: 'کابین',
  cinema: 'سینمایی',
};

export function HudOverlay({
  hud,
  muted,
  steerMode,
  onTogglePause,
  onToggleMute,
  onCycleCamera,
  onSteerButton,
  onDriftHold,
  onNitroHold,
  onBrakeHold,
}: HudOverlayProps) {
  const [ghostHpPct, setGhostHpPct] = useState(100);
  const ghostTimerRef = useRef<number | null>(null);
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const nitroPct = Math.max(0, Math.min(100, (hud.nitro / Math.max(0.1, hud.nitroCap)) * 100));

  useEffect(() => {
    if (hpPct >= ghostHpPct) {
      setGhostHpPct(hpPct);
      return;
    }
    if (ghostTimerRef.current !== null) window.clearTimeout(ghostTimerRef.current);
    ghostTimerRef.current = window.setTimeout(() => {
      setGhostHpPct(hpPct);
    }, 280);
    return () => {
      if (ghostTimerRef.current !== null) window.clearTimeout(ghostTimerRef.current);
    };
  }, [hpPct, ghostHpPct]);

  const speedOpacity = Math.max(
    0,
    Math.min(0.55, (hud.speedKph - 175) / 130 + (hud.isBoosting ? 0.25 : 0)),
  );
  const isDanger = hud.bustProgress > 0.2 || hpPct < 28;
  const isBoost = !isDanger && hud.isBoosting;
  const isStreet = hud.mode === 'street';

  const activeBuffs: string[] = [];
  if (hud.buffs.shield > 0) activeBuffs.push(`سپر ${hud.buffs.shield.toFixed(0)}ث`);
  if (hud.buffs.gun > 0) activeBuffs.push(`مسلسل ${hud.buffs.gun.toFixed(0)}ث`);
  if (hud.buffs.ball > 0) activeBuffs.push(`گوی ${hud.buffs.ball.toFixed(0)}ث`);
  if (hud.buffs.magnet > 0) activeBuffs.push(`آهنربا ${hud.buffs.magnet.toFixed(0)}ث`);
  if (hud.buffs.infNitro > 0) activeBuffs.push(`توربو ${hud.buffs.infNitro.toFixed(0)}ث`);

  const slopeSign = hud.slopeGrade > 0.08 ? 'سربالایی' : hud.slopeGrade < -0.08 ? 'سرازیری' : '';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* GPU-composited radial vignettes at z-0 (strictly behind HUD controls & cards) */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <div
          className="fixed inset-0 will-change-[opacity]"
          style={{
            background:
              'radial-gradient(ellipse at 50% 50%, transparent 58%, rgba(0,0,0,0.52) 100%)',
          }}
        />
        <div
          className="fixed inset-0 transition-opacity duration-150 will-change-[opacity]"
          style={{
            opacity: isDanger ? 1 : 0,
            background:
              'radial-gradient(ellipse at 50% 50%, transparent 54%, rgba(239,68,68,0.52) 100%)',
          }}
        />
        <div
          className="fixed inset-0 transition-opacity duration-150 will-change-[opacity]"
          style={{
            opacity: isBoost ? 1 : 0,
            background:
              'radial-gradient(ellipse at 50% 50%, transparent 56%, rgba(34,211,238,0.34) 100%)',
          }}
        />
        <div
          className="fixed inset-0 transition-opacity duration-100 will-change-[opacity]"
          style={{
            opacity: hud.isBraking ? 1 : 0,
            background:
              'radial-gradient(ellipse at 50% 85%, rgba(239,68,68,0.28) 0%, transparent 65%)',
          }}
        />
        {speedOpacity > 0.02 && (
          <div
            className="fixed inset-0 transition-opacity duration-150 will-change-[opacity]"
            style={{
              opacity: speedOpacity,
              background:
                'radial-gradient(ellipse at 50% 55%, transparent 62%, rgba(255,255,255,0.22) 100%)',
            }}
          />
        )}
        <div
          className="fixed inset-0 transition-opacity duration-150 will-change-[opacity]"
          style={{
            opacity: hud.isSlowMo ? 1 : 0,
            background:
              'radial-gradient(ellipse at 50% 50%, transparent 48%, rgba(245,158,11,0.34) 85%, rgba(6,182,212,0.42) 100%)',
          }}
        />
      </div>

      {/* Top HUD Row */}
      <div className="relative z-10 flex items-start justify-between px-2.5 sm:px-3 pt-[max(10px,env(safe-area-inset-top))] gap-1.5 sm:gap-2">
        {/* Top-Right Cluster (RTL start): Wanted, Score, Combo, Coins */}
        <div
          className={`rounded-xl bg-[#080c18]/84 border px-2 sm:px-3 py-1.5 sm:py-2 text-right shadow-lg min-w-0 flex-1 max-w-[122px] sm:max-w-[185px] ${
            isStreet ? 'border-violet-400/35' : 'border-white/15'
          }`}
          style={{ textShadow: '0 1px 2px #000' }}
        >
          <div
            className="text-amber-400 tracking-wider sm:tracking-widest text-xs sm:text-sm leading-none mb-1"
            aria-label={`سطح تعقیب ${hud.wantedStars} از ۵`}
          >
            {'★'.repeat(hud.wantedStars)}
            <span className="text-white/25">{'★'.repeat(5 - hud.wantedStars)}</span>
          </div>
          <div className="flex items-center gap-1.5 font-black text-xs sm:text-sm text-white tabular-nums truncate">
            <span data-testid="hud-score">{hud.score.toLocaleString('fa-IR')}</span>
            {hud.combo > 1 && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] sm:text-[11px] font-black">
                ×{hud.combo}
              </span>
            )}
            {hud.raceTotal > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-violet-500/90 text-white text-[10px] font-black whitespace-nowrap">
                مقام {hud.racePosition}/{hud.raceTotal}
              </span>
            )}
          </div>
          <div className="text-[10px] sm:text-[11px] text-slate-300 tabular-nums mt-0.5 truncate">
            رکورد {hud.bestScore.toLocaleString('fa-IR')} · سکه {hud.coins.toLocaleString('fa-IR')}
          </div>
        </div>

        {/* Top-Center Utility Buttons */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            aria-label="توقف مسابقه"
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-[#080c18]/85 border border-white/20 text-white flex items-center justify-center hover:bg-slate-800 cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4 sm:w-5 sm:h-5" fill="currentColor" aria-hidden="true">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'فعال‌سازی صدا' : 'قطع صدا'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-[#080c18]/85 border border-white/20 text-white flex items-center justify-center hover:bg-slate-800 cursor-pointer"
          >
            {muted ? (
              <svg viewBox="0 0 24 24" className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <line x1="22" y1="9" x2="16" y2="15" />
                <line x1="16" y1="9" x2="22" y2="15" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                <path d="M18.5 5.5a9 9 0 0 1 0 13" />
              </svg>
            )}
          </button>
          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-camera-btn"
            aria-label={`زاویه دوربین: ${CAMERA_LABEL[hud.cameraMode]}`}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            className="w-9 h-9 sm:w-auto sm:h-11 sm:px-2.5 rounded-xl bg-[#080c18]/85 border border-white/20 text-slate-100 text-xs font-bold flex items-center justify-center gap-1 hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4 text-cyan-300" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
            <span className="hidden sm:inline">{CAMERA_LABEL[hud.cameraMode]}</span>
          </button>
        </div>

        {/* Top-Left Cluster: Biome, Weather, Distance & Route Progress */}
        <div
          className={`rounded-xl bg-[#080c18]/84 border px-2 sm:px-3 py-1.5 sm:py-2 text-left shadow-lg min-w-0 flex-1 max-w-[162px] sm:max-w-[215px] ${
            isStreet ? 'border-violet-400/35' : 'border-white/15'
          }`}
          style={{ textShadow: '0 1px 2px #000' }}
        >
          <div className="text-[10px] sm:text-sm font-black text-white leading-tight whitespace-nowrap truncate">
            {hud.zoneName} ·{' '}
            <span className={`tabular-nums ${isStreet ? 'text-violet-300' : 'text-cyan-300'}`}>
              {(hud.distanceMeters / 1000).toFixed(2)} km
            </span>
          </div>
          <div className="text-[9.5px] sm:text-[11px] text-slate-300 leading-tight truncate mt-0.5">
            {hud.weatherLabel}
            {slopeSign ? ` · ${slopeSign}` : ''}
          </div>
          <div className="w-full h-1.5 bg-white/15 rounded-full overflow-hidden mt-1.5">
            <div
              className={`h-full w-full rounded-full origin-right transition-transform duration-150 will-change-transform ${
                isStreet ? 'bg-violet-400' : 'bg-cyan-400'
              }`}
              style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.progressPct / 100))})` }}
            />
          </div>
          {activeBuffs.length > 0 && (
            <div className="text-[10px] font-bold text-amber-300 mt-1 truncate">
              {activeBuffs.join(' · ')}
            </div>
          )}
        </div>
      </div>

      {/* Bust Warning Banner */}
      {hud.bustProgress > 0.25 && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 bg-red-600/95 border border-red-300/60 px-4 py-1.5 rounded-xl text-xs sm:text-sm font-black text-white shadow-lg">
          پلیس در آستانه دستگیری است — سرعت بگیر!
        </div>
      )}

      {/* Action Slow-Motion Indicator */}
      {hud.isSlowMo && (
        <div className="fixed top-[14%] left-1/2 -translate-x-1/2 bg-amber-400/95 text-slate-950 border border-white/60 px-4 py-1 rounded-xl text-xs sm:text-sm font-black shadow-[0_0_24px_rgba(245,158,11,0.75)] whitespace-nowrap">
          صحنه آهسته سینمایی · انفجار پلیس
        </div>
      )}

      {/* Event Popup */}
      {hud.popupText && (
        <div
          key={hud.popupTick}
          className="fixed top-[22%] left-0 right-0 text-center font-black text-xl sm:text-2xl pointer-events-none"
          style={{ color: hud.popupColor, textShadow: '0 3px 10px #000' }}
        >
          {hud.popupText}
        </div>
      )}

      {/* Central Ergonomic Brake Button (accessible from either thumb & desktop mouse) */}
      <div className="fixed bottom-[max(90px,calc(env(safe-area-inset-bottom)+74px))] left-1/2 -translate-x-1/2 pointer-events-auto">
        <button
          type="button"
          data-testid="hud-brake-btn"
          aria-label="ترمز"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onBrakeHold(true);
          }}
          onPointerUp={() => onBrakeHold(false)}
          onPointerCancel={() => onBrakeHold(false)}
          className={`min-w-[100px] sm:min-w-[114px] h-9 sm:h-10 rounded-xl border-2 text-xs sm:text-sm font-black tracking-wide transition-transform cursor-pointer shadow-lg ${
            hud.isBraking
              ? 'scale-94 bg-red-600 border-red-300 text-white shadow-[0_0_20px_rgba(239,68,68,0.65)]'
              : 'bg-[#080c18]/86 border-red-400/60 text-red-200 hover:bg-red-950/75'
          }`}
        >
          ترمز
        </button>
      </div>

      {/* Bottom Compact Digital Cockpit */}
      <div
        className={`fixed bottom-[max(14px,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 rounded-2xl bg-[#080c18]/88 border px-3 sm:px-4 py-2 flex items-center gap-2.5 sm:gap-3.5 shadow-xl ${
          isStreet ? 'border-violet-400/40' : 'border-white/15'
        }`}
      >
        <div className="text-center min-w-[60px] sm:min-w-[70px]">
          {/* Live RPM / Shift Indicator Bar */}
          <div className="flex gap-0.5 mb-1 h-1.5" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((seg) => {
              const active = hud.rpmPct >= (seg + 1) * 12;
              const segColor = seg >= 6 ? 'bg-red-500' : seg >= 4 ? 'bg-amber-400' : 'bg-cyan-400';
              return (
                <span
                  key={seg}
                  className={`flex-1 rounded-xs transition-opacity duration-75 ${
                    active ? segColor : 'bg-white/15'
                  }`}
                />
              );
            })}
          </div>
          <div
            data-testid="hud-speed"
            className="font-speed text-2xl sm:text-3xl font-bold leading-none text-white"
          >
            {hud.speedKph}
          </div>
          <div
            className={`text-[10px] tracking-wider mt-0.5 font-bold ${
              hud.rpmPct >= 88 ? 'text-red-400' : 'text-slate-400'
            }`}
          >
            KM/H · D{hud.gear}
            {hud.rpmPct >= 88 ? ' ▲' : ''}
          </div>
        </div>

        <div className="flex flex-col gap-1.5 w-20 sm:w-28">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold text-slate-300 w-5 text-left">HP</span>
            <div className="relative flex-1 h-2 bg-white/15 rounded-full overflow-hidden">
              <div
                className="absolute inset-0 bg-red-300/50 origin-right transition-transform duration-300 will-change-transform"
                style={{ transform: `scaleX(${ghostHpPct / 100})` }}
              />
              <div
                className={`relative h-full w-full rounded-full origin-right transition-transform duration-100 will-change-transform ${
                  hpPct > 55 ? 'bg-emerald-400' : hpPct > 28 ? 'bg-amber-400' : 'bg-red-500'
                }`}
                style={{ transform: `scaleX(${hpPct / 100})` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold text-cyan-300 w-5 text-left">N2O</span>
            <div className="flex-1 h-2 bg-white/15 rounded-full overflow-hidden">
              <div
                className="h-full w-full bg-cyan-400 rounded-full origin-right transition-transform duration-100 will-change-transform"
                style={{ transform: `scaleX(${nitroPct / 100})` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Ergonomic Mobile Touch Action Pads */}
      <div className="fixed bottom-[max(16px,env(safe-area-inset-bottom))] left-3 flex flex-col items-start gap-2.5 pointer-events-auto">
        {steerMode === 'buttons' && (
          <button
            type="button"
            aria-label="فرمان چپ"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              onSteerButton(-1);
            }}
            onPointerUp={() => onSteerButton(0)}
            onPointerCancel={() => onSteerButton(0)}
            className="w-16 h-14 rounded-2xl border-2 border-white/35 bg-[#080c18]/82 active:bg-white/25 text-white font-black text-xl flex items-center justify-center cursor-pointer shadow-lg"
          >
            ◀
          </button>
        )}
        <button
          type="button"
          aria-label="دریفت"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onDriftHold(true);
          }}
          onPointerUp={() => onDriftHold(false)}
          onPointerCancel={() => onDriftHold(false)}
          className={`w-[68px] h-[68px] sm:w-[74px] sm:h-[74px] rounded-full border-2 text-sm font-black transition-transform cursor-pointer shadow-lg ${
            hud.isDrifting
              ? 'scale-92 bg-amber-400/35 border-amber-300 text-amber-200'
              : 'bg-[#080c18]/80 border-white/40 text-white'
          }`}
        >
          دریفت
        </button>
      </div>

      <div className="fixed bottom-[max(16px,env(safe-area-inset-bottom))] right-3 flex flex-col items-end gap-2.5 pointer-events-auto">
        {steerMode === 'buttons' && (
          <button
            type="button"
            aria-label="فرمان راست"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              onSteerButton(1);
            }}
            onPointerUp={() => onSteerButton(0)}
            onPointerCancel={() => onSteerButton(0)}
            className="w-16 h-14 rounded-2xl border-2 border-white/35 bg-[#080c18]/82 active:bg-white/25 text-white font-black text-xl flex items-center justify-center cursor-pointer shadow-lg"
          >
            ▶
          </button>
        )}
        <button
          type="button"
          aria-label="نیترو"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onNitroHold(true);
          }}
          onPointerUp={() => onNitroHold(false)}
          onPointerCancel={() => onNitroHold(false)}
          className={`w-[68px] h-[68px] sm:w-[74px] sm:h-[74px] rounded-full border-2 text-sm font-black transition-transform cursor-pointer shadow-lg ${
            hud.isBoosting
              ? 'scale-92 bg-cyan-400/35 border-cyan-300 text-cyan-200'
              : 'bg-[#080c18]/80 border-white/40 text-white'
          }`}
        >
          نیترو
        </button>
      </div>
    </div>
  );
}
