import { CelestialBodyDef } from '../game/celestial';
import { CelestialIcon } from './CelestialIcon';

interface LevelCompleteModalProps {
  open: boolean;
  completedLevel: number;
  reachedBody: CelestialBodyDef | null;
  nextDestination: CelestialBodyDef;
  rewardedLife: boolean;
  score: number;
  lives: number;
  nextSpeed: number;
  onContinue: () => void;
}

export function LevelCompleteModal({
  open,
  completedLevel,
  reachedBody,
  nextDestination,
  rewardedLife,
  score,
  lives,
  nextSpeed,
  onContinue,
}: LevelCompleteModalProps) {
  if (!open || !reachedBody) return null;

  const nextLevel = completedLevel + 1;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#07090D]/76 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="level-complete-title"
    >
      <div
        className="animate-overlay-reveal max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-xl border border-white/12 bg-[#121720] p-6 sm:p-8 text-center shadow-2xl"
        style={{ touchAction: 'pan-y' }}
      >
        <p className="text-xs font-medium tracking-[0.06em] text-[#FBBF24]">
          Livello {completedLevel} completato
        </p>

        <div className="my-3 flex justify-center">
          <CelestialIcon body={reachedBody} size={92} />
        </div>

        <h2
          id="level-complete-title"
          className="font-display text-4xl font-bold tracking-[0.06em] text-[#F4F1EA]"
        >
          {reachedBody.name}
        </h2>
        <p className="mt-1 text-sm text-[#C7C2B8]">
          Hai raggiunto {reachedBody.articleName}.
        </p>

        {rewardedLife && (
          <p className="mt-3 font-mono text-xs font-semibold tracking-[0.03em] text-[#FDE047]">
            +1 vita bonus ottenuta (traguardo ogni 5 livelli)
          </p>
        )}

        {/* New descending obstacle preview */}
        <div className="mt-5 border-y border-white/10 py-4 text-center">
          <span className="block text-[11px] font-medium tracking-[0.05em] text-[#9C968A]">
            Nuovo elemento dal livello {nextLevel}
          </span>
          <span className="mt-1 block text-sm font-medium text-[#F4F1EA]">
            {reachedBody.name}:{' '}
            <span className="font-mono text-[#FBBF24] tabular-nums">
              {reachedBody.hp} {reachedBody.hp === 1 ? 'colpo' : 'colpi'}
            </span>
            <span className="text-[#9C968A]"> · si divide in </span>
            <span className="font-mono text-[#FBBF24] tabular-nums">
              {reachedBody.splitCount} meteore
            </span>
          </span>
          <span className="mt-1 block text-xs text-[#9C968A]">
            Prossima destinazione: <strong className="text-[#E5E0D5]">{nextDestination.name}</strong>
          </span>
        </div>

        {/* Compact unboxed metrics */}
        <div className="mt-4 grid grid-cols-3 gap-3 text-center">
          <div>
            <span className="block text-[11px] text-[#9C968A]">Punti</span>
            <span className="mt-0.5 block font-mono text-base font-semibold text-[#F4F1EA] tabular-nums">
              {score.toLocaleString('it-IT')}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-[#9C968A]">Vite</span>
            <span className="mt-0.5 block font-mono text-base font-semibold text-[#FDE68A] tabular-nums">
              {lives}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-[#9C968A]">Velocità</span>
            <span className="mt-0.5 block font-mono text-base font-semibold text-[#FBBF24] tabular-nums">
              {nextSpeed.toFixed(1)}×
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onContinue}
          className="mt-6 w-full rounded-lg bg-[#F59E0B] px-6 py-3.5 text-sm font-semibold text-[#0B0E14] hover:bg-[#FBBF24] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A] transition-all cursor-pointer"
        >
          Continua al Livello {nextLevel}
        </button>
      </div>
    </div>
  );
}
