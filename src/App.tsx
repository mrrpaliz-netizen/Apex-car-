import { useCallback, useEffect, useRef, useState } from 'react';
import { GarageOverlay } from './components/GarageOverlay';
import { HudOverlay } from './components/HudOverlay';
import { MenuOverlay } from './components/MenuOverlay';
import { StatusModal } from './components/StatusModal';
import { BIOMES, DEFAULT_GRAPHICS, DEFAULT_HANDLING } from './game/constants';
import { HighwayEngine } from './game/engine';
import {
  applyVehicleUpgrade,
  getVehicleHandling,
  getVehicleTuning,
  loadSaveData,
  persistSaveData,
  purchaseOrSelectTuningPart,
} from './game/physics';
import {
  BodyKitStyle,
  FlameColor,
  GameMode,
  GamePhase,
  GraphicsSettings,
  HandlingSettings,
  HeadlightTint,
  HudSnapshot,
  LiveryStyle,
  RimStyle,
  RunSummary,
  SaveData,
  SpoilerStyle,
  TouchSteerMode,
  UnderglowColor,
  UpgradeKey,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  speedKph: 0,
  hp: 120,
  maxHp: 120,
  nitro: 1,
  nitroCap: 1,
  score: 0,
  bestScore: 0,
  coins: 0,
  runCoins: 0,
  distanceMeters: 0,
  progressPct: 0,
  zoneIndex: 0,
  zoneName: BIOMES[0].name,
  weatherLabel: BIOMES[0].weatherLabel,
  weather: BIOMES[0].weather,
  wantedStars: 0,
  combo: 1,
  bustProgress: 0,
  gear: 1,
  buffs: { shield: 0, gun: 0, ball: 0, magnet: 0, infNitro: 0 },
  popupText: '',
  popupColor: '#f5c542',
  popupTick: 0,
  cameraMode: 'chase',
  isBoosting: false,
  isDrifting: false,
  isBraking: false,
  isSlowMo: false,
  slopeGrade: 0,
  rpmPct: 0,
  racePosition: 0,
  raceTotal: 0,
  mode: 'rally',
};

const CARBON_HOOD_COST = 150;

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HighwayEngine | null>(null);

  const [save, setSave] = useState<SaveData>(() => loadSaveData(window.localStorage));
  const saveRef = useRef(save);
  saveRef.current = save;

  const [mode, setMode] = useState<GameMode>('rally');
  const [phase, setPhase] = useState<GamePhase>('title');
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const [muted, setMuted] = useState(false);
  const [notice, setNotice] = useState('');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [summary, setSummary] = useState<RunSummary | null>(null);

  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  const updateSave = useCallback((updater: (draft: SaveData) => void, refreshPreview = false) => {
    const prev = saveRef.current;
    const next: SaveData = {
      ...prev,
      colors: { ...prev.colors },
      upgrades: Object.fromEntries(
        Object.entries(prev.upgrades).map(([k, v]) => [k, { ...v }]),
      ),
      handling: Object.fromEntries(
        Object.entries(prev.handling ?? {}).map(([k, v]) => [k, { ...v }]),
      ),
      tuning: Object.fromEntries(
        Object.entries(prev.tuning ?? {}).map(([k, v]) => [k, { ...v }]),
      ),
      unlockedParts: [...(prev.unlockedParts ?? [])],
      graphics: { ...(prev.graphics ?? DEFAULT_GRAPHICS) },
    };
    updater(next);
    saveRef.current = next;
    persistSaveData(next, window.localStorage);
    engineRef.current?.setSave(next);
    setSave(next);
    if (refreshPreview) {
      engineRef.current?.refreshVehiclePreview();
    }
  }, []);

  const handleStart = useCallback((fromDist = 0) => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setNotice('');
    setSummary(null);
    setPhase('playing');
    document.body.dataset.state = 'playing';
    engineRef.current?.startRun(fromDist);
  }, []);

  const handleOpenGarage = useCallback(() => {
    setNotice('');
    setPhase('garage');
    engineRef.current?.enterGarage();
  }, []);

  const handleExitGarage = useCallback(() => {
    setNotice('');
    setPhase('title');
    engineRef.current?.exitGarage();
  }, []);

  const handleTogglePause = useCallback(() => {
    const cur = phaseRef.current;
    if (cur !== 'playing' && cur !== 'paused') return;
    const nextPaused = cur === 'playing';
    setPhase(nextPaused ? 'paused' : 'playing');
    engineRef.current?.setPaused(nextPaused);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new HighwayEngine(container, saveRef.current, {
      onHudUpdate: (nextHud) => setHud(nextHud),
      onGameOver: (runSummary) => {
        persistSaveData(saveRef.current, window.localStorage);
        setSave({ ...saveRef.current });
        setSummary(runSummary);
        setPhase('gameover');
      },
    });
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      setPhase('playing');
      document.body.dataset.state = 'playing';
      engine.startRun(0, true);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Global keyboard shortcuts for Title start, Garage exit, Pause, Mute, Camera
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phaseRef.current === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        handleStart(0);
        return;
      }
      if (e.code === 'Escape' && phaseRef.current === 'garage') {
        e.preventDefault();
        handleExitGarage();
        return;
      }
      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (phaseRef.current === 'playing' || phaseRef.current === 'paused') {
          e.preventDefault();
          handleTogglePause();
        }
        return;
      }
      if (e.code === 'KeyM') {
        handleToggleMute();
        return;
      }
      if (e.code === 'KeyC' && phaseRef.current === 'playing') {
        engineRef.current?.cycleCameraMode();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStart, handleExitGarage, handleTogglePause, handleToggleMute]);

  const handleSelectMode = (nextMode: GameMode) => {
    setMode(nextMode);
    engineRef.current?.setMode(nextMode);
  };

  const handleSelectVehicle = (id: number) => {
    setNotice('');
    updateSave((draft) => {
      draft.selectedVehicle = id;
    }, true);
  };

  const handleSelectColor = (color: number) => {
    setNotice('');
    updateSave((draft) => {
      draft.colors[draft.selectedVehicle] = color;
    }, true);
  };

  const handleUpgrade = (key: UpgradeKey) => {
    setNotice('');
    const previewDraft = structuredClone(saveRef.current);
    const check = applyVehicleUpgrade(previewDraft, previewDraft.selectedVehicle, key);
    if (!check.ok) {
      if (check.reason === 'insufficient_coins') {
        setNotice('سکه کافی برای این ارتقا ندارید!');
      }
      return;
    }
    updateSave((draft) => {
      applyVehicleUpgrade(draft, draft.selectedVehicle, key);
    }, true);
  };

  const applyTuningWithCheck = (
    partId: string,
    cost: number,
    assign: (draft: SaveData) => void,
  ) => {
    setNotice('');
    const cur = saveRef.current;
    const owned = cost <= 0 || cur.unlockedParts.includes(partId);
    if (!owned && cur.coins < cost) {
      setNotice(`برای باز کردن این قطعه به ${cost} سکه نیاز دارید!`);
      return;
    }
    updateSave((draft) => {
      const res = purchaseOrSelectTuningPart(draft, partId, cost);
      if (res.ok) assign(draft);
    }, true);
  };

  const handleSelectRim = (rim: RimStyle, cost: number) => {
    applyTuningWithCheck(`rim_${rim}`, cost, (draft) => {
      draft.tuning[draft.selectedVehicle] = {
        ...getVehicleTuning(draft, draft.selectedVehicle),
        rim,
      };
    });
  };

  const handleSelectSpoiler = (spoiler: SpoilerStyle, cost: number) => {
    applyTuningWithCheck(`spoiler_${spoiler}`, cost, (draft) => {
      draft.tuning[draft.selectedVehicle] = {
        ...getVehicleTuning(draft, draft.selectedVehicle),
        spoiler,
      };
    });
  };

  const handleSelectBodyKit = (bodyKit: BodyKitStyle, cost: number) => {
    applyTuningWithCheck(`kit_${bodyKit}`, cost, (draft) => {
      draft.tuning[draft.selectedVehicle] = {
        ...getVehicleTuning(draft, draft.selectedVehicle),
        bodyKit,
      };
    });
  };

  const handleSelectUnderglow = (underglow: UnderglowColor, cost: number) => {
    applyTuningWithCheck(`glow_${underglow}`, cost, (draft) => {
      draft.tuning[draft.selectedVehicle] = {
        ...getVehicleTuning(draft, draft.selectedVehicle),
        underglow,
      };
    });
  };

  const handleSelectHeadlightTint = (headlightTint: HeadlightTint, cost: number) => {
    applyTuningWithCheck(`hl_${headlightTint}`, cost, (draft) => {
      draft.tuning[draft.selectedVehicle] = {
        ...getVehicleTuning(draft, draft.selectedVehicle),
        headlightTint,
      };
    });
  };

  const handleSelectLivery = (livery: LiveryStyle, cost: number) => {
    applyTuningWithCheck(`liv_${livery}`, cost, (draft) => {
      draft.tuning[draft.selectedVehicle] = {
        ...getVehicleTuning(draft, draft.selectedVehicle),
        livery,
      };
    });
  };

  const handleSelectFlameColor = (flameColor: FlameColor, cost: number) => {
    applyTuningWithCheck(`flame_${flameColor}`, cost, (draft) => {
      draft.tuning[draft.selectedVehicle] = {
        ...getVehicleTuning(draft, draft.selectedVehicle),
        flameColor,
      };
    });
  };

  const handleUpdateGraphics = (patch: Partial<GraphicsSettings>) => {
    updateSave((draft) => {
      draft.graphics = {
        ...(draft.graphics ?? DEFAULT_GRAPHICS),
        ...patch,
      };
    });
    engineRef.current?.applyGraphicsSettings();
  };

  const handleToggleCarbonHood = () => {
    const cur = saveRef.current;
    const currentHood = getVehicleTuning(cur, cur.selectedVehicle).carbonHood;
    if (currentHood) {
      setNotice('');
      updateSave((draft) => {
        draft.tuning[draft.selectedVehicle] = {
          ...getVehicleTuning(draft, draft.selectedVehicle),
          carbonHood: false,
        };
      }, true);
      return;
    }
    applyTuningWithCheck('hood_carbon', CARBON_HOOD_COST, (draft) => {
      draft.tuning[draft.selectedVehicle] = {
        ...getVehicleTuning(draft, draft.selectedVehicle),
        carbonHood: true,
      };
    });
  };

  const handleUpdateHandling = (patch: Partial<HandlingSettings>) => {
    updateSave((draft) => {
      draft.handling[draft.selectedVehicle] = {
        ...getVehicleHandling(draft, draft.selectedVehicle),
        ...patch,
      };
    }, true);
  };

  const handleResetHandling = () => {
    updateSave((draft) => {
      draft.handling[draft.selectedVehicle] = { ...DEFAULT_HANDLING };
    }, true);
  };

  const handleSelectSteerMode = (steerMode: TouchSteerMode) => {
    updateSave((draft) => {
      draft.steerMode = steerMode;
    });
  };

  const handleReturnToTitle = () => {
    setSummary(null);
    setPhase('title');
    engineRef.current?.returnToTitle();
  };

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#070a12]">
      {/* Isolated WebGL canvas container (never re-rendered by HUD state) */}
      <div
        ref={mountRef}
        data-testid="game-canvas-container"
        className="fixed inset-0 w-full h-full"
      />

      {phase === 'title' && (
        <MenuOverlay
          mode={mode}
          save={save}
          notice={notice}
          onSelectMode={handleSelectMode}
          onSelectVehicle={handleSelectVehicle}
          onSelectColor={handleSelectColor}
          onUpgrade={handleUpgrade}
          onSelectSteerMode={handleSelectSteerMode}
          onOpenGarage={handleOpenGarage}
          onStart={() => handleStart(0)}
        />
      )}

      {phase === 'garage' && (
        <GarageOverlay
          mode={mode}
          save={save}
          notice={notice}
          onExit={handleExitGarage}
          onStartRace={() => handleStart(0)}
          onSelectVehicle={handleSelectVehicle}
          onSelectColor={handleSelectColor}
          onUpgrade={handleUpgrade}
          onSelectRim={handleSelectRim}
          onSelectSpoiler={handleSelectSpoiler}
          onSelectBodyKit={handleSelectBodyKit}
          onSelectUnderglow={handleSelectUnderglow}
          onSelectHeadlightTint={handleSelectHeadlightTint}
          onSelectLivery={handleSelectLivery}
          onSelectFlameColor={handleSelectFlameColor}
          onToggleCarbonHood={handleToggleCarbonHood}
          onUpdateHandling={handleUpdateHandling}
          onResetHandling={handleResetHandling}
          onUpdateGraphics={handleUpdateGraphics}
          onZoom={(delta) => engineRef.current?.adjustGarageZoom(delta)}
          onCameraPreset={(yaw, pitch, dist) =>
            engineRef.current?.setGarageCameraPreset(yaw, pitch, dist)
          }
        />
      )}

      {(phase === 'playing' || phase === 'paused') && (
        <HudOverlay
          hud={hud}
          muted={muted}
          steerMode={save.steerMode}
          onTogglePause={handleTogglePause}
          onToggleMute={handleToggleMute}
          onCycleCamera={() => engineRef.current?.cycleCameraMode()}
          onSteerButton={(dir) => engineRef.current?.setTouchSteerButton(dir)}
          onDriftHold={(active) => engineRef.current?.setHoldDrift(active)}
          onNitroHold={(active) => engineRef.current?.setHoldNitro(active)}
          onBrakeHold={(active) => engineRef.current?.setHoldBrake(active)}
        />
      )}

      <StatusModal
        phase={phase}
        summary={summary}
        onResume={handleTogglePause}
        onRestart={() => handleStart(0)}
        onContinueCheckpoint={() => handleStart(summary?.checkpointDist ?? 0)}
        onReturnToTitle={handleReturnToTitle}
      />
    </main>
  );
}
