import { STARTING_LIVES } from '../game/types';
import { CelestialBodyDef } from '../game/celestial';

interface LifeLostModalProps {
  open: boolean;
  level: number;
  destination: CelestialBodyDef;
  lives: number;
  score: number;
  timeRemainingLabel: string;
  onContinue: () => void;
}

export function LifeLostModal({
  open,
  level,
  destination,
  lives,
  score,
  timeRemainingLabel,
  onContinue,
}: LifeLostModalProps) {
  if (!open) return null;

  const totalSlots = Math.min(6, Math.max(STARTING_LIVES, lives + 1));

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#07090D]/76 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="life-lost-title"
    >
      <div
        className="animate-overlay-reveal max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-xl border border-white/12 bg-[#121720] p-6 sm:p-8 text-center shadow-2xl"
        style={{ touchAction: 'pan-y' }}
      >
        <p className="text-xs font-medium tracking-[0.06em] text-[#F87171]">
          Hai perso una vita
        </p>

        <div
          className="my-4 flex items-center justify-center gap-2.5"
          aria-label={`Vite rimanenti: ${lives}`}
        >
          {Array.from({ length: totalSlots }).map((_, idx) => {
            const active = idx < lives;
            return (
              <svg
                key={idx}
                width="26"
                height="26"
                viewBox="0 0 18 18"
                aria-hidden="true"
                className="shrink-0"
              >
                <path
                  d="M9 1.8L14.5 13.8L11.2 15.2L9 13.2L6.8 15.2L3.5 13.8L9 1.8Z"
                  fill={active ? '#F4F1EA' : 'rgba(248,113,113,0.12)'}
                  stroke={active ? '#F59E0B' : 'rgba(248,113,113,0.55)'}
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
              </svg>
            );
          })}
        </div>

        <h2
          id="life-lost-title"
          className="font-display text-4xl font-bold tracking-[0.06em] text-[#F4F1EA]"
        >
          Livello {level} · {destination.name}
        </h2>
        <p className="mt-2 text-sm text-[#C7C2B8]">
          Il gioco si è fermato. Riprenderai dallo stesso livello con lo schermo pulito e le
          meteore in arrivo dall&apos;alto.
        </p>

        <div className="mt-5 grid grid-cols-3 gap-3 border-y border-white/10 py-4 text-center">
          <div>
            <span className="block text-[11px] text-[#9C968A]">Punti</span>
            <span className="mt-0.5 block font-mono text-base font-semibold text-[#F4F1EA] tabular-nums">
              {score.toLocaleString('it-IT')}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-[#9C968A]">Vite</span>
            <span className="mt-0.5 block font-mono text-base font-semibold text-[#F87171] tabular-nums">
              {lives}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-[#9C968A]">Tempo liv.</span>
            <span className="mt-0.5 block font-mono text-base font-semibold text-[#FBBF24] tabular-nums">
              {timeRemainingLabel}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onContinue}
          className="mt-6 w-full rounded-lg bg-[#F59E0B] px-6 py-3.5 text-sm font-semibold text-[#0B0E14] hover:bg-[#FBBF24] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDE68A] transition-all cursor-pointer"
        >
          Riprendi Livello {level}
        </button>
      </div>
    </div>
  );
}
