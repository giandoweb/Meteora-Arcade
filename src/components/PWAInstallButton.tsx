import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex h-11 sm:h-10 items-center gap-1.5 rounded-lg border border-white/12 bg-[#121720]/75 px-3 text-xs font-medium text-[#E5E0D5] hover:border-amber-400/50 hover:text-[#FBBF24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] transition-colors cursor-pointer whitespace-nowrap"
        aria-label="Installa l'app sulla schermata Home"
      >
        <Download className="h-3.5 w-3.5 text-[#FBBF24]" aria-hidden="true" />
        <span className="hidden sm:inline">Installa</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex h-11 sm:h-10 items-center gap-1.5 rounded-lg border border-white/12 bg-[#121720]/75 px-3 text-xs font-medium text-[#E5E0D5] hover:border-amber-400/50 hover:text-[#FBBF24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] transition-colors cursor-pointer whitespace-nowrap"
          aria-label="Aggiungi alla schermata Home"
        >
          <Download className="h-3.5 w-3.5 text-[#FBBF24]" aria-hidden="true" />
          <span className="hidden sm:inline">Installa</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#07090D]/80 px-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="animate-overlay-reveal w-full max-w-sm rounded-xl border border-white/12 bg-[#121720] p-6 text-left shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <h3
                  id="ios-install-title"
                  className="font-display text-2xl font-bold tracking-[0.04em] text-[#F4F1EA]"
                >
                  Aggiungi alla Home
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Chiudi"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-[#9C968A] hover:text-[#F4F1EA] cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#C7C2B8]">
                1. Tocca l&apos;icona <strong className="text-[#F4F1EA]">Condividi</strong> nella
                barra di Safari.
                <br />
                2. Scorri e scegli{' '}
                <strong className="text-[#F4F1EA]">Aggiungi alla schermata Home</strong>.
                <br />
                3. L&apos;app apparirà con l&apos;icona di <strong className="text-[#FBBF24]">METEORA</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#F59E0B] px-4 py-2.5 text-sm font-semibold text-[#0B0E14] hover:bg-[#FBBF24] cursor-pointer"
              >
                Ho capito
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
