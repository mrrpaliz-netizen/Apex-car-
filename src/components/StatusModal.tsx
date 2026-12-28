import { GamePhase, RunSummary } from '../game/types';

interface StatusModalProps {
  phase: GamePhase;
  summary: RunSummary | null;
  onResume: () => void;
  onRestart: () => void;
  onContinueCheckpoint: () => void;
  onReturnToTitle: () => void;
}

export function StatusModal({
  phase,
  summary,
  onResume,
  onRestart,
  onContinueCheckpoint,
  onReturnToTitle,
}: StatusModalProps) {
  if (phase !== 'paused' && phase !== 'gameover') return null;

  if (phase === 'paused') {
    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/65"
        role="dialog"
        aria-modal="true"
        aria-label="توقف مسابقه"
      >
        <div className="w-full max-w-sm rounded-2xl bg-[#0a0f1e]/96 border border-white/15 p-6 text-center shadow-2xl flex flex-col gap-4">
          <h2 className="text-2xl font-black text-white">مسابقه متوقف شد</h2>
          <p className="text-xs text-slate-300">
            برای ادامه رانندگی یا بازگشت به گاراژ یکی از گزینه‌ها را انتخاب کنید.
          </p>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="w-full min-h-[46px] rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-sm cursor-pointer"
            >
              ادامه مسابقه
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="w-full min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-sm cursor-pointer"
            >
              شروع از ابتدا
            </button>
            <button
              type="button"
              onClick={onReturnToTitle}
              className="w-full min-h-[44px] rounded-xl bg-transparent hover:bg-white/5 border border-white/15 text-slate-300 font-bold text-sm cursor-pointer"
            >
              بازگشت به گاراژ
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!summary) return null;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/72"
      role="dialog"
      aria-modal="true"
      aria-label="نتیجه مسابقه"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#0a0f1e]/96 border border-white/15 p-6 text-center shadow-2xl flex flex-col gap-4">
        <div>
          <h2
            className={`text-2xl sm:text-3xl font-black ${
              summary.victory ? 'text-amber-300' : summary.isNewRecord ? 'text-cyan-300' : 'text-white'
            }`}
          >
            {summary.isNewRecord && !summary.victory ? 'رکورد جدید ثبت شد!' : summary.reason}
          </h2>
          {summary.victory && (
            <p className="text-xs text-emerald-300 font-bold mt-1">
              مسابقه با موفقیت تکمیل شد · جایزه ویژه +۱۵۰ سکه
            </p>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <div className="text-[11px] text-slate-400">امتیاز نهایی</div>
            <div className="text-lg font-black text-white tabular-nums mt-0.5">
              {summary.score.toLocaleString('fa-IR')}
            </div>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <div className="text-[11px] text-slate-400">مسافت طی‌شده</div>
            <div className="text-lg font-black text-cyan-300 tabular-nums mt-0.5">
              {(summary.distanceMeters / 1000).toFixed(2)} km
            </div>
          </div>
          <div className="rounded-xl bg-white/5 border border-white/10 p-3">
            <div className="text-[11px] text-slate-400">سکه کسب‌شده</div>
            <div className="text-lg font-black text-amber-300 tabular-nums mt-0.5">
              +{summary.runCoins.toLocaleString('fa-IR')}
            </div>
          </div>
        </div>

        <div className="text-xs text-slate-300 flex justify-center gap-3 tabular-nums">
          <span>سبقت مماس: {summary.nearMisses}</span>
          <span aria-hidden="true">·</span>
          <span>انهدام: {summary.takedowns}</span>
          <span aria-hidden="true">·</span>
          <span>اوج تعقیب: {summary.maxWanted} ستاره</span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onRestart}
            className="flex-1 min-h-[48px] rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-base cursor-pointer"
          >
            مسابقه دوباره
          </button>
          {summary.checkpointDist > 0 && (
            <button
              type="button"
              onClick={onContinueCheckpoint}
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm cursor-pointer"
            >
              ادامه از {summary.checkpointName}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onReturnToTitle}
          className="w-full min-h-[42px] rounded-xl bg-transparent hover:bg-white/5 border border-white/15 text-slate-300 font-bold text-sm cursor-pointer"
        >
          بازگشت به گاراژ
        </button>
      </div>
    </div>
  );
}
